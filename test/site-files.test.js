'use strict';
// Uploads, counted downloads, visit tracking, the contact form, security headers and path protection — REAL server, REAL HTTP.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const { start, owner, PNG, JPG, WEBP, APK, EXE } = require('./helpers');

const boot = async (t, opts) => { const srv = await start(opts); t.after(async () => { await srv.close(); srv.cleanup(); }); return srv; };
const ok = (r, s = 200) => { assert.equal(r.status, s, 'expected ' + s + ' got ' + r.status + ': ' + String(r.text).slice(0, 300)); return r; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 3000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out waiting for a condition'); await sleep(25); } };
const events = srv => { try { return fs.readFileSync(path.join(srv.dataDir, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch (e) { return []; } };
const publish = async o => ok(await o.post('/api/admin/publish', { confirm: true }));
const up = (c, name, buf, kind) => c.raw('POST', '/api/admin/upload?filename=' + encodeURIComponent(name) + (kind ? '&kind=' + kind : ''), { rawBody: buf });
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const MOBILE = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36';
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36';
const APP = { slug: 'dl-app', name: 'Download App', tagline: { ar: 'تطبيق', en: 'App' }, description: { ar: 'وصف', en: 'Desc' }, url_mode: 'apps' };

// verbatim path (fetch would normalise ../ away before sending it)
const rawReq = (B, p, { method = 'GET', headers = {}, chunks } = {}) => new Promise((resolve, reject) => {
  const u = new URL(B); const chunked = !!chunks;
  const req = http.request({ host: u.hostname, port: u.port, path: p, method, headers: Object.assign({}, headers, chunked ? { 'Transfer-Encoding': 'chunked' } : {}) }, res => { const ch = []; res.on('data', c => ch.push(c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(ch).toString('utf8') })); });
  req.on('error', e => resolve({ status: 0, error: e.code || String(e), text: '', headers: {} }));
  for (const c of chunks || []) req.write(c); req.end();
});

test('uploads: valid files are stored under random safe names, hashed and served with safe headers', async t => {
  const srv = await boot(t); const o = await owner(srv); const anon = srv.client();
  for (const [name, buf, type, mime] of [['Logo Photo.PNG', PNG, 'png', 'image/png'], ['shot.jpeg', JPG, 'jpg', 'image/jpeg'], ['pic.webp', WEBP, 'webp', 'image/webp'], ['my app v1.apk', APK, 'apk', 'application/vnd.android.package-archive']]) {
    const r = ok(await up(o, name, buf)).json; assert.equal(r.type, type); assert.equal(r.size, buf.length); assert.equal(r.sha256, sha(buf), name + ': sha-256 is of the stored bytes');
    assert.match(r.name, new RegExp('^[a-z0-9]{8}-[a-z0-9-]+\\.' + type + '$')); assert.equal(r.url, '/uploads/' + r.name);
    assert.deepEqual(fs.readFileSync(path.join(srv.dataDir, 'uploads', r.name)), buf);
    const g = ok(await anon.get(r.url)); assert.equal(g.headers.get('content-type'), mime); assert.equal(g.headers.get('x-content-type-options'), 'nosniff'); assert.match(g.headers.get('content-security-policy') || '', /sandbox/);
    if (type === 'apk') assert.match(g.headers.get('content-disposition') || '', /attachment; filename="[\w.-]+\.apk"/);
    if (type === 'png') { const rg = await anon.get(r.url, { headers: { Range: 'bytes=0-3' } }); assert.equal(rg.status, 206); assert.match(rg.headers.get('content-range'), new RegExp('^bytes 0-3/' + buf.length + '$')); assert.equal((await anon.get(r.url, { headers: { Range: 'bytes=99999-' } })).status, 416); }
  }
  // hostile / odd file names never leave the uploads folder and never keep the client's characters
  const t1 = ok(await up(o, '../../evil.png', PNG)).json; assert.match(t1.name, /^[a-z0-9]{8}-evil\.png$/); assert.ok(fs.existsSync(path.join(srv.dataDir, 'uploads', t1.name))); assert.ok(!fs.existsSync(path.join(srv.dataDir, 'evil.png')));
  assert.match(ok(await up(o, 'صورة.png', PNG)).json.name, /^[a-z0-9]{8}-file\.png$/); assert.match(ok(await up(o, '.png', PNG)).json.name, /^[a-z0-9]{8}-file\.png$/, 'a bare extension still goes through the content check and gets a generated name');
  assert.match(ok(await up(o, 'a;b"c<d>.png', PNG)).json.name, /^[a-z0-9]{8}-a-b-c-d\.png$/);
  assert.deepEqual(fs.readdirSync(path.join(srv.dataDir, 'uploads')).filter(f => f.startsWith('.')), [], 'no temp files left');
});

test('uploads: wrong type, disguised files, empty, oversized and unauthenticated uploads are refused', async t => {
  const srv = await boot(t, { env: { UPLOAD_MAX_IMAGE_MB: '0.001' } }); const o = await owner(srv); const dir = path.join(srv.dataDir, 'uploads');
  const refuse = async (r, status, needle) => { assert.equal(r.status, status, r.status + ' ' + r.text.slice(0, 200)); assert.equal(r.json.ok, false); if (needle) assert.ok(r.json.error.includes(needle), r.json.error); };
  await refuse(await up(o, 'virus.png', EXE), 400, 'لا يطابق');                                  // Windows executable renamed .png
  await refuse(await up(o, 'real.png', JPG), 400, 'لا يطابق');                                    // a JPEG called .png
  await refuse(await up(o, 'fake.apk', JPG), 400, 'لا يطابق');                                    // an image called .apk
  await refuse(await up(o, 'plain.apk', Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(60)])), 400, 'لا يطابق');   // a zip that is not an APK
  for (const n of ['run.exe', 'page.html', 'x.php', 'vector.svg', 'script.js', 'archive.zip', 'noextension', 'a.png.exe', 'a.']) await refuse(await up(o, n, PNG), 400, 'امتداد');
  await refuse(await up(o, 'empty.png', Buffer.alloc(0)), 400, 'فارغ'); await refuse(await up(o, 'tiny.png', Buffer.from([0x89, 0x50])), 400, 'فارغ');
  await refuse(await up(o, 'a.png', PNG, 'video'), 400, 'لا يناسب'); await refuse(await up(o, 'a.png', PNG, 'bogus'), 400);
  await refuse(await up(o, 'big.png', Buffer.concat([PNG, Buffer.alloc(4000, 7)])), 413, 'أكبر');           // over UPLOAD_MAX_IMAGE_MB (content-length known)
  const chunked = await rawReq(srv.B, '/api/admin/upload?filename=big2.png', { method: 'POST', headers: { Cookie: o.cookie, 'X-CSRF-Token': o.csrf, Origin: srv.B }, chunks: Array.from({ length: 6 }, () => Buffer.alloc(1000, 9)) });
  assert.ok(chunked.status === 413 || chunked.status === 0, 'streamed oversize upload is cut off (got ' + chunked.status + ' ' + (chunked.error || '') + ')');
  const anon = srv.client(); assert.equal((await up(anon, 'a.png', PNG)).status, 401);
  const noCsrf = await o.raw('POST', '/api/admin/upload?filename=a.png', { rawBody: PNG, headers: { 'X-CSRF-Token': '' } }); assert.equal(noCsrf.status, 403); assert.equal(noCsrf.json.code, 'csrf');
  await sleep(150); assert.deepEqual(fs.readdirSync(dir), [], 'nothing was stored by any refused upload (and no temp files remain)');
});

test('media library: usage tracking, safe delete, used files cannot be deleted', async t => {
  const srv = await boot(t); const o = await owner(srv); const anon = srv.client();
  const a = ok(await up(o, 'icon.png', PNG)).json, b = ok(await up(o, 'unused.png', PNG)).json;
  ok(await o.post('/api/admin/apps', { ...APP, icon: a.url })); let list = ok(await o.get('/api/admin/uploads')).json.items;
  assert.equal(list.find(f => f.name === a.name).used, true); assert.equal(list.find(f => f.name === b.name).used, false); assert.equal(list.find(f => f.name === a.name).url, a.url);
  const d = await o.del('/api/admin/uploads/' + a.name); assert.equal(d.status, 409, 'a file used by the draft/published content stays');
  ok(await o.del('/api/admin/uploads/' + b.name)); assert.ok(!fs.existsSync(path.join(srv.dataDir, 'uploads', b.name))); assert.equal((await anon.get(b.url)).status, 404);
  assert.equal((await o.del('/api/admin/uploads/' + b.name)).status, 404);
  for (const bad of ['x.png', '..%2fusers.json', 'A1234567-x.png', 'secret.key']) assert.equal((await o.del('/api/admin/uploads/' + bad)).status, 400, bad);
  assert.ok(fs.existsSync(path.join(srv.dataDir, 'users.json')), 'nothing outside uploads was touched');
  await publish(o); const page = ok(await anon.get('/apps/dl-app/')).text; assert.ok(page.includes(a.url), 'the uploaded icon is used on the public page'); assert.deepEqual(ok(await anon.get(a.url)).text.length > 0, true);
});

test('counted downloads: /dl/<slug> serves the uploaded APK, counts people (not bots, not resumed transfers), never stores an IP', async t => {
  const srv = await boot(t, { env: { TRUST_PROXY_HOPS: '1' } });
  // distinct visitors = distinct addresses (cookieless: daily hash of address + browser)
  const o = await owner(srv); const anon = srv.client(); const apk = ok(await up(o, 'tikboz-test.apk', APK)).json;
  ok(await o.post('/api/admin/apps', { ...APP, apk_url: apk.url })); assert.equal((await anon.get('/dl/dl-app')).status, 404, 'not downloadable before it is published');
  await publish(o); assert.ok(ok(await anon.get('/apps/dl-app/')).text.includes('href="/dl/dl-app"'), 'the app page links to the counted URL');
  const dl = async (p, headers) => anon.get(p, { headers: Object.assign({ 'User-Agent': MOBILE }, headers) });

  const g = ok(await dl('/dl/dl-app')); assert.equal(g.headers.get('content-type'), 'application/vnd.android.package-archive'); assert.match(g.headers.get('content-disposition'), /attachment; filename="dl-app\.apk"/); assert.match(g.headers.get('content-security-policy'), /sandbox/); assert.equal(g.text.length, APK.length);
  await waitFor(() => events(srv).filter(e => e.t === 'dl').length === 1);
  assert.equal(srv.S.tracker.stats(0, 'x').dlTotal, 1);
  // not counted: crawlers, HEAD, resumed ranges
  ok(await dl('/dl/dl-app', { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }));
  assert.equal((await anon.raw('HEAD', '/dl/dl-app', { headers: { 'User-Agent': MOBILE } })).status, 200);
  assert.equal((await dl('/dl/dl-app', { Range: 'bytes=10-' })).status, 206);
  // counted: a first ranged request (bytes=0-) is still one download; a second visitor is another one; same visitor twice = 2 downloads, 1 unique
  assert.equal((await dl('/dl/DL-APP/', { Range: 'bytes=0-', 'X-Forwarded-For': '198.51.100.7' })).status, 206);
  ok(await dl('/dl/dl-app', { 'X-Forwarded-For': '198.51.100.7' })); ok(await dl('/dl/dl-app', { 'X-Forwarded-For': '198.51.100.8' }));
  await waitFor(() => events(srv).filter(e => e.t === 'dl').length === 4); await sleep(150);
  assert.equal(events(srv).filter(e => e.t === 'dl').length, 4, 'bots, HEAD and resumed ranges were not counted');
  const st = ok(await o.get('/api/admin/stats?days=0')).json; assert.equal(st.dlTotal, 4); assert.equal(st.dl['dl-app'].n, 4); assert.equal(st.dl['dl-app'].u, 3, 'three different visitors (one of them downloaded twice)');
  assert.equal(ok(await o.get('/api/admin/dashboard')).json.stats.totalDownloads, 4);
  // privacy: no IP address is ever written
  const raw = fs.readFileSync(path.join(srv.dataDir, 'events.jsonl'), 'utf8'); assert.ok(!/127\.0\.0\.1|198\.51\.100|"ip"|::1/.test(raw), 'the events file holds no IP address');

  // external https target: counted redirect
  ok(await o.put('/api/admin/apps/dl-app', { ...APP, apk_url: 'https://downloads.example.test/app.apk' })); await publish(o);
  const rd = await dl('/dl/dl-app'); assert.equal(rd.status, 302); assert.equal(rd.headers.get('location'), 'https://downloads.example.test/app.apk'); assert.match(rd.headers.get('cache-control'), /no-store/);
  await waitFor(() => events(srv).filter(e => e.t === 'dl').length === 5);
  // rename keeps the old counted link alive; hiding the download or the app turns it into a 404 page
  ok(await o.put('/api/admin/apps/dl-app', { ...APP, slug: 'dl-app-2', apk_url: 'https://downloads.example.test/app.apk' })); await publish(o);
  assert.equal((await dl('/dl/dl-app')).status, 302, 'the old slug still resolves'); assert.equal((await dl('/dl/dl-app-2')).status, 302);
  ok(await o.put('/api/admin/apps/dl-app', { ...APP, slug: 'dl-app-2', apk_url: 'https://downloads.example.test/app.apk', show_download: false })); await publish(o);
  assert.equal((await dl('/dl/dl-app-2')).status, 404); assert.ok(!ok(await anon.get('/apps/dl-app-2/')).text.includes('/dl/dl-app-2'), 'no download button when the download is switched off');
  for (const p of ['/dl/', '/dl/nope', '/dl/%ZZ', '/dl/..%2fusers.json']) { const r = await dl(p); assert.equal(r.status, 404, p); assert.ok(!/scrypt/.test(r.text)); }
});

test('visit tracking: page views, referrers, countries, devices, browsers, languages, clicks — cookieless, no IP, bots and junk ignored', async t => {
  const srv = await boot(t); const o = await owner(srv); const anon = srv.client();
  const beacon = (obj, headers, raw) => anon.raw('POST', '/api/t', { rawBody: Buffer.from(raw !== undefined ? raw : JSON.stringify(obj)), headers: Object.assign({ 'Content-Type': 'text/plain', 'User-Agent': MOBILE, 'CF-IPCountry': 'DZ' }, headers) });
  const pv1 = await beacon({ t: 'pv', v: 'v1', s: 's1', k: 'k1', p: '/', r: 'https://www.google.com/search?q=whsto', l: 'ar' }); assert.equal(pv1.status, 204);
  assert.equal(pv1.setCookie.length, 0, 'no cookie is ever set on visitors');
  assert.equal((await beacon({ t: 'pv', v: 'v1', s: 's1', k: 'k2', p: '/contact/' }, { 'User-Agent': MOBILE })).status, 204);
  assert.equal((await beacon({ t: 'pv', v: 'v2', s: 's2', k: 'k3', p: '/' }, { 'User-Agent': DESKTOP, 'CF-IPCountry': 'FR' })).status, 204);
  assert.equal((await beacon({ t: 'clk', v: 'v1', s: 's1', k: 'k4', p: '/', h: 'https://example.com/out', n: 'Go' })).status, 204);
  // ignored, but still answered 204 (analytics must never break a page)
  for (const [obj, h, raw] of [[{ t: 'pv', v: 'bot', s: 'bot', p: '/' }, { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' }], [{ t: 'nope', v: 'x', p: '/' }], [null, {}, 'not json'], [null, {}, ''], [null, {}, JSON.stringify({ t: 'pv', v: 'x'.repeat(6000), p: '/' })], [{ t: 'pv', v: 'headless', p: '/' }, { 'User-Agent': 'HeadlessChrome/126' }]]) assert.equal((await beacon(obj, h, raw)).status, 204);
  assert.equal((await anon.get('/api/t')).status, 404);
  await waitFor(() => events(srv).length === 4); await sleep(150); assert.equal(events(srv).length, 4, 'only the 4 real events were stored');
  const s = ok(await o.get('/api/admin/stats?days=0')).json;
  assert.equal(s.pv, 3); assert.equal(s.visitors, 2); assert.equal(s.sessions, 2); assert.equal(s.countries.DZ, 1); assert.equal(s.countries.FR, 1); assert.equal(s.devices.mobile, 1); assert.equal(s.devices.desktop, 1); assert.equal(s.langs.ar, 1);
  assert.equal(s.refs['www.google.com'], 1); assert.equal(s.refs.direct, 1); assert.equal(s.entry['/'], 2); assert.equal(s.flow['/ → /contact/'], 1); assert.equal(s.clkTotal, 1); assert.equal(s.clicks['Go ← https://example.com/out'], 1);
  assert.ok(!/127\.0\.0\.1|"ip"/.test(fs.readFileSync(path.join(srv.dataDir, 'events.jsonl'), 'utf8')), 'no IP in the analytics file');
  assert.equal((await srv.client().get('/api/admin/stats')).status, 401, 'statistics are admin-only');
});

test('contact form: stored for the admin, validated, honeypot, same-origin only, never trusted as HTML', async t => {
  const srv = await boot(t, { env: { TRUST_PROXY_HOPS: '1' } }); const o = await owner(srv); const anon = srv.client();   // behind a proxy the client address comes from X-Forwarded-For, so each case can use its own address
  let n = 0; const fresh = () => '198.51.100.' + (10 + n++);
  const send = (b, x = {}) => anon.post('/api/contact', b, Object.assign({ headers: { 'X-Forwarded-For': x.ip || fresh() } }, x.origin !== undefined ? { origin: x.origin } : {}));
  const stored = async () => ok(await o.get('/api/admin/messages')).json;
  const GOOD = { name: 'Amine', email: 'amine@example.test', message: 'Hello, I would like to ask about TIKBOZ.' };
  assert.equal((await stored()).items.length, 0);
  ok(await send({ ...GOOD, message: '<img src=x onerror=alert(1)> ' + GOOD.message }, { ip: '203.0.113.5' }));
  const m = await stored(); assert.equal(m.items.length, 1); assert.equal(m.unread, 1); const msg = m.items[0];
  assert.equal(msg.name, 'Amine'); assert.equal(msg.email, GOOD.email); assert.equal(msg.read, false); assert.equal(msg.ipt, '203.0.113.0', 'only a truncated IP is kept'); assert.ok(msg.message.startsWith('<img src=x'), 'stored verbatim — the panel escapes it on display');
  assert.ok(!/203\.0\.113\.5/.test(fs.readFileSync(path.join(srv.dataDir, 'messages.jsonl'), 'utf8')), 'the full address is never written');
  // mark read / unread / delete
  assert.equal(ok(await o.post('/api/admin/messages/' + msg.id + '/read', { read: true })).json.message.read, true); assert.equal((await stored()).unread, 0);
  ok(await o.post('/api/admin/messages/' + msg.id + '/read', { read: false })); assert.equal((await stored()).unread, 1);
  assert.equal((await o.post('/api/admin/messages/m-nope/read', {})).status, 404);
  ok(await o.del('/api/admin/messages/' + msg.id)); assert.equal((await stored()).items.length, 0); assert.equal((await o.del('/api/admin/messages/' + msg.id)).status, 404);
  // validation
  for (const b of [{ ...GOOD, name: '' }, { ...GOOD, email: 'nope' }, { ...GOOD, email: 'a b@c.d' }, { ...GOOD, message: 'hey' }, { name: { a: 1 }, email: ['x'], message: 12345 }, {}]) { const r = await send(b); assert.equal(r.status, 400, JSON.stringify(b)); assert.equal(r.json.ok, false); }
  const asJson = rawBody => anon.raw('POST', '/api/contact', { rawBody: Buffer.from(rawBody), headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': fresh() } });
  assert.equal((await asJson('{broken')).status, 400); assert.equal((await asJson(JSON.stringify({ ...GOOD, message: 'x'.repeat(20000) }))).status, 413, 'bodies over 16 KB are refused');
  // honeypot: looks successful to a bot, stores nothing
  assert.equal(ok(await send({ ...GOOD, website: 'http://spam.example' })).json.ok, true); assert.equal((await stored()).items.length, 0);
  // origin: another site cannot post on a visitor's behalf; a request with no Origin (curl, a mobile app) is fine
  assert.equal((await send(GOOD, { origin: 'https://evil.example' })).status, 403); assert.equal((await stored()).items.length, 0);
  ok(await send({ ...GOOD, message: 'y'.repeat(2500) }, { origin: null })); assert.equal((await stored()).items[0].message.length, 2000, 'messages are clipped to 2000 characters');
  assert.equal((await anon.raw('GET', '/api/admin/messages')).status, 401, 'only admins read messages');
});

test('contact form: 5 attempts per 10 minutes per address — invalid attempts count too — and another address is unaffected', async t => {
  const srv = await boot(t, { env: { TRUST_PROXY_HOPS: '1' } }); const o = await owner(srv); const anon = srv.client();
  const send = (b, ip) => anon.post('/api/contact', b, { headers: { 'X-Forwarded-For': ip } }); const GOOD = { name: 'Amine', email: 'amine@example.test', message: 'Hello, this is a normal message.' };
  for (let i = 0; i < 5; i++) ok(await send(GOOD, '192.0.2.9'));
  const limited = await send(GOOD, '192.0.2.9'); assert.equal(limited.status, 429); assert.equal(limited.json.ok, false);
  ok(await send(GOOD, '192.0.2.10'));                                                                                     // somebody else can still write
  assert.equal(ok(await o.get('/api/admin/messages')).json.items.length, 6, 'the refused attempt stored nothing');
  for (let i = 0; i < 5; i++) assert.equal((await send({ ...GOOD, email: 'bad' }, '192.0.2.77')).status, 400);              // a spammer probing with invalid data is throttled as well
  assert.equal((await send({ ...GOOD, email: 'bad' }, '192.0.2.77')).status, 429);
});

test('security headers on the public site and the admin panel; the panel ships no inline script', async t => {
  const srv = await boot(t); const anon = srv.client();
  const home = ok(await anon.get('/')); const h = n => home.headers.get(n) || '';
  assert.match(h('content-security-policy'), /default-src 'self'/); assert.match(h('content-security-policy'), /object-src 'none'/); assert.match(h('content-security-policy'), /frame-ancestors 'self'/); assert.doesNotMatch(h('content-security-policy'), /script-src[^;]*unsafe-inline/);
  assert.equal(h('x-content-type-options'), 'nosniff'); assert.equal(h('x-frame-options'), 'SAMEORIGIN'); assert.match(h('referrer-policy'), /strict-origin/); assert.match(h('permissions-policy'), /camera=\(\)/); assert.equal(home.headers.get('x-powered-by'), null);
  for (const p of ['/admin/', '/admin']) {
    const a = ok(await anon.get(p)); const g = n => a.headers.get(n) || '';
    assert.match(g('content-security-policy'), /default-src 'none'/); assert.match(g('content-security-policy'), /frame-ancestors 'none'/); assert.doesNotMatch(g('content-security-policy'), /unsafe-inline|unsafe-eval/); assert.equal(g('x-frame-options'), 'DENY'); assert.match(g('cache-control'), /no-store/); assert.match(g('x-robots-tag'), /noindex/);
    assert.ok(a.text.includes('<title>WHSTO — لوحة التحكم</title>')); assert.ok(!/<script(?![^>]*\ssrc=)/i.test(a.text), 'no inline <script>'); assert.ok(!/\son\w+=/i.test(a.text), 'no inline event handlers'); assert.ok(!/<style/i.test(a.text), 'no inline <style>');
  }
  assert.equal(ok(await anon.get('/admin/js/core.js')).headers.get('content-type'), 'application/javascript; charset=utf-8'); assert.equal((await anon.get('/admin/js/nope.js')).status, 404);
  const api = ok(await anon.get('/api/admin/health')); assert.match(api.headers.get('cache-control'), /no-store/); assert.equal(api.json.server, 'whsto');
  // wrong methods / unknown routes answer with clean JSON or a 404 page, never a stack trace
  for (const [m, p, s] of [['POST', '/', 405], ['PUT', '/admin/', 405], ['DELETE', '/contact/', 405], ['GET', '/api/nope', 404], ['GET', '/api/admin/nope', 404], ['GET', '/api/contact', 404], ['PATCH', '/api/admin/site', 405]]) { const r = await anon.raw(m, p); assert.equal(r.status, s, m + ' ' + p); assert.ok(!/at .*\.js:\d+|node_modules|Error:/.test(r.text), 'no stack trace in ' + p); }
  const nf = await anon.get('/no-such-page/'); assert.equal(nf.status, 404); assert.match(nf.text, /<meta name="robots" content="noindex">/);
  assert.equal(ok(await anon.get('/health')).json.ok, true);
  // robots + sitemap + manifest
  const robots = ok(await anon.get('/robots.txt')).text; for (const d of ['/admin', '/api/', '/preview/', '/dl/']) assert.ok(robots.includes('Disallow: ' + d), d); assert.ok(robots.includes('Sitemap: https://whsto.com/sitemap.xml'));
  const sm = ok(await anon.get('/sitemap.xml')).text; for (const p of ['/', '/contact/', '/legal/', '/privacy/', '/terms/', '/tikboz/', '/tikboz/privacy/', '/apps/socialnova/']) assert.ok(sm.includes('<loc>https://whsto.com' + p + '</loc>'), p); assert.ok(!/admin|preview|\/dl\//.test(sm));
  assert.equal(JSON.parse(ok(await anon.get('/site.webmanifest')).text).short_name, 'WHSTO');
});

test('path protection: no traversal out of public/ or uploads/, no dotfiles, no directory listings, no leaks', async t => {
  const SECRET = 'unit-test-session-secret-0123456789';
  const srv = await boot(t, { env: { SESSION_SECRET: SECRET } }); const o = await owner(srv); ok(await up(o, 'ok.png', PNG));
  const leak = /scrypt|"salt"|SESSION_SECRET|createServer|require\(|root:x:|unit-test-session-secret/;
  const probes = ['/uploads/../users.json', '/uploads/..%2fusers.json', '/uploads/%2e%2e/users.json', '/uploads/%2e%2e%2fusers.json', '/uploads/..%5cusers.json', '/uploads/../secret.key', '/uploads/../audit.jsonl', '/uploads/../content/published.json',
    '/admin/../users.json', '/admin/..%2f..%2fusers.json', '/admin/%2e%2e/%2e%2e/server.js', '/admin/%2e%2e%2f%2e%2e%2fserver.js', '/assets/../../server.js', '/assets/..%2f..%2fserver.js', '/css/..%2f..%2fserver.js', '/js/%2e%2e/%2e%2e/package.json', '/assets/img/..%5c..%5cserver.js',
    '/../../../../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '//etc/passwd', '/assets/%00.png', '/uploads/%00', '/uploads/', '/assets/', '/css/', '/js/', '/admin/js/', '/views/home.html', '/lib/users.js', '/server.js', '/package.json', '/seed/content.json', '/data/users.json', '/.env', '/.git/config', '/assets/.hidden', '/uploads/.up-abc', '/%ZZ', '/assets/%ZZ', '/uploads/%ZZ', '/admin/%ZZ'];
  for (const p of probes) { const r = await rawReq(srv.B, p); assert.ok([400, 404].includes(r.status), p + ' -> ' + r.status); assert.ok(!leak.test(r.text), p + ' leaked something'); assert.ok(!/at .*\.js:\d+/.test(r.text), p + ' showed a stack trace'); }
  // an authenticated admin gets nothing extra from file paths either
  for (const p of ['/uploads/../users.json', '/admin/../users.json']) { const r = await rawReq(srv.B, p, { headers: { Cookie: o.cookie } }); assert.equal(r.status, 404, p); }
  // the secret from the environment never appears in any response, and no secret.key file is created when SESSION_SECRET is given
  assert.ok(!fs.existsSync(path.join(srv.dataDir, 'secret.key')));
  for (const p of ['/', '/admin/', '/api/admin/health', '/api/admin/me', '/api/admin/backup', '/api/admin/content', '/api/public/site-contact', '/js/config.js']) assert.ok(!leak.test(ok(await o.get(p)).text), p + ' must not expose secrets');
});

test('without SESSION_SECRET a random secret.key (mode 0600) is created once and reused after a restart', async t => {
  const srv = await start(); const f = path.join(srv.dataDir, 'secret.key');
  const key = fs.readFileSync(f, 'utf8').trim(); assert.ok(key.length >= 32); if (process.platform !== 'win32') assert.equal(fs.statSync(f).mode & 0o777, 0o600);
  const c = await owner(srv); const csrf = c.csrf; const cookie = c.cookie; await srv.close();
  const again = await start({ dataDir: srv.dataDir }); t.after(async () => { await again.close(); srv.cleanup(); });
  assert.equal(fs.readFileSync(f, 'utf8').trim(), key, 'same secret after the restart'); const c2 = again.client(); c2.cookie = cookie; c2.csrf = csrf;
  assert.equal(ok(await c2.get('/api/admin/me')).json.csrf, csrf, 'CSRF tokens stay valid across restarts because the secret is persistent');
  ok(await c2.put('/api/admin/site', { contact: { email: 'after-restart@example.test' } }));
});

'use strict';
// WIRDAN | Qurana: the public pages registered with Google Play, and the account deletion form.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (l, p) => fs.readFileSync(path.join(ROOT, l, 'apps/wirdan', p, 'index.html'), 'utf8');
const LANGS = [['ar', '', 'rtl'], ['en', 'en', 'ltr'], ['fr', 'fr', 'ltr']];

test('five public pages in three languages, with canonical address, share image and links between them', () => {
  for (const [lang, dir, d] of LANGS) for (const p of ['', 'privacy', 'terms', 'delete-account', 'support']) {
    const h = read(dir, p), url = 'https://whsto.com/' + (dir ? dir + '/' : '') + 'apps/wirdan/' + (p ? p + '/' : '');
    assert.ok(h.includes(`<html lang="${lang}" dir="${d}"`), url); assert.ok(h.includes(`<link rel="canonical" href="${url}">`), url);
    assert.ok(h.includes('wirdan-og.jpg') && h.includes('data-skin="wdn"') && !h.includes('content="noindex"'), url); assert.ok(/<title>[^<]*WIRDAN \| Qurana/.test(h), url);
    assert.ok(fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8').includes(`<loc>${url}</loc>`), 'sitemap: ' + url);
  }
  for (const [, dir] of LANGS) for (const p of ['privacy', 'terms', 'delete-account', 'support']) assert.ok(read(dir, '').includes(`href="/${dir ? dir + '/' : ''}apps/wirdan/${p}/"`), dir + p);
});

test('no store or download link is shown before a real one exists, and structured data claims nothing unconfirmed', () => {
  const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed/content.json'), 'utf8')).apps.find(a => a.id === 'wirdan');
  for (const [, dir] of LANGS) { const h = read(dir, ''); if (!app.play_url) { assert.ok(!/href="[^"]*play\.google/.test(h) && !h.includes('installUrl')); assert.ok(/<span class="btn btn-soon">/.test(h)); } assert.ok(!/aggregateRating|"review"/.test(h)); }
  assert.ok(read('', '').includes('كل يوم أقرب إلى الله'));
});

test('only the deletion page may talk to the account server, and it names app and developer', () => {
  const api = 'https://wirdan-api-ba2g.onrender.com';
  for (const [, dir] of LANGS) for (const p of ['', 'privacy', 'terms', 'delete-account', 'support']) { const csp = /connect-src([^;]*);/.exec(read(dir, p))[1]; assert.equal(csp.includes(api), p === 'delete-account', dir + p); }
  const h = read('', 'delete-account'); assert.ok(h.includes('<title>حذف حساب WIRDAN | Qurana والبيانات</title>') && h.includes('WHSTO') && h.includes(`data-api="${api}"`) && h.includes('/js/delete-account.js') && h.includes('<noscript>'));
  assert.ok(!/<script(?![^>]*(src=|ld\+json))/.test(h), 'no inline script');
});

test('the deletion form: validation, both outcomes, code, status and failure', async t => {
  let chromium; try { ({ chromium } = require('playwright')); } catch (e) { return t.skip('playwright is not installed'); }
  let b; try { b = await chromium.launch(); } catch (e) { return t.skip('no browser'); } t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 360, height: 780 } }), sent = []; let mode = 'ok'; const errors = []; p.on('pageerror', e => errors.push(e.message));
  const type = f => ({ html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml' })[f.split('.').pop()] || 'application/octet-stream';
  await p.route('**/*', async r => {
    const u = new URL(r.request().url()), H = { 'access-control-allow-origin': 'https://whsto.com', 'access-control-allow-headers': 'content-type' }, json = (status, o) => r.fulfill({ status, headers: H, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.hostname === 'whsto.com') { let f = path.join(ROOT, decodeURIComponent(u.pathname)); if (u.pathname.endsWith('/')) f += 'index.html'; return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: type(f) }) : r.fulfill({ status: 404, body: '' }); }
    if (u.hostname !== 'wirdan-api-ba2g.onrender.com' || mode === 'down') return r.abort();
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const d = r.request().postDataJSON(); sent.push([r.request().method(), u.pathname, d]);
    if (u.pathname.endsWith('/confirm')) return d.code === 'GOOD' ? json(200, { ref: 'ABCDEFGH23', status: 'completed' }) : json(400, { error: 'invalid_code' });
    if (r.request().method() === 'GET') return json(200, { ref: 'ABCDEFGH23', status: 'rejected', reason: '<b>x</b>' });
    if (d.password) return d.password === 'right' ? json(200, { ref: 'ABCDEFGH23', status: 'completed' }) : json(401, { error: 'invalid_credentials' });
    return json(202, { ref: 'ABCDEFGH23', status: 'pending', codeSent: mode === 'mail' });
  });
  const open = () => p.goto('https://whsto.com/en/apps/wirdan/delete-account/'), out = p.locator('#del-out'), send = () => p.click('#del-f button');
  const until = re => p.waitForFunction(s => new RegExp(s).test(document.getElementById('del-out').textContent), re);
  await open(); await send(); await until('valid e-mail'); await p.fill('#del-email', 'a@example.com'); await send(); await until('permanent'); assert.equal(sent.length, 0, 'nothing is sent before consent');
  await p.check('[name=confirm]'); await p.fill('#del-pw', 'wrong'); await send(); await until('incorrect'); assert.equal(await p.inputValue('#del-pw'), '', 'the password does not stay on the page');
  await p.fill('#del-pw', 'right'); await send(); await until('have been deleted'); assert.match(await out.textContent(), /ABCDEFGH23/); assert.deepEqual(sent.at(-1)[2], { email: 'a@example.com', confirm: true, lang: 'en', password: 'right' }); assert.ok(await p.isHidden('#del-f'));
  await open(); await p.fill('#del-email', 'a@example.com'); await p.check('[name=confirm]'); await send(); await until('Nothing has been deleted'); assert.match(await out.locator('a').getAttribute('href'), /^mailto:.*ABCDEFGH23/);
  mode = 'mail'; await open(); await p.fill('#del-email', 'a@example.com'); await p.check('[name=confirm]'); await send(); await until('30 minutes'); await p.fill('#del-code', 'BAD'); await p.click('#del-c button'); await until('wrong or has expired'); await p.fill('#del-code', 'GOOD'); await p.click('#del-c button'); await until('have been deleted');
  await p.click('#del-s summary'); await p.fill('#del-ref', 'abcdefgh23'); await p.click('#del-r button'); await p.waitForFunction(() => /Rejected/.test(document.getElementById('del-rout').textContent)); assert.equal(await p.locator('#del-rout b').count(), 0, 'the reason is shown as text');
  mode = 'down'; await open(); await p.fill('#del-email', 'a@example.com'); await p.check('[name=confirm]'); await send(); await until('could not be reached'); assert.equal(await out.locator('a').count(), 1);
  assert.deepEqual(errors, []); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling');
});

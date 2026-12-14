'use strict';
// Unit tests for the building blocks (no HTTP): sanitiser, URL rules, model validators, store, users, sessions, throttling,
// upload sniffing, tracking, audit diff, legacy import, helpers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const H = require(path.join(ROOT, 'lib/html')), M = require(path.join(ROOT, 'lib/model')), U = require(path.join(ROOT, 'lib/util')), HTTP = require(path.join(ROOT, 'lib/http'));
const { Store } = require(path.join(ROOT, 'lib/store')), { Users, UserError, can, PERMS, checkPassword, outranks } = require(path.join(ROOT, 'lib/users'));
const { Sessions, LoginThrottle, RateLimiter } = require(path.join(ROOT, 'lib/auth')), { sniff } = require(path.join(ROOT, 'lib/uploads')), { Tracker } = require(path.join(ROOT, 'lib/tracking'));
const { diff } = require(path.join(ROOT, 'lib/audit')), { mergeLegacy, legacyTransform } = require(path.join(ROOT, 'lib/legacy')), { contactTokens, publicContact } = require(path.join(ROOT, 'lib/render'));
const { start } = require('./helpers');
const SEED = path.join(ROOT, 'seed', 'content.json');
const tmp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'whsto-u-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const QUIET = { log() {}, warn() {}, error() {} };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ------------------------------------------------------------------------------------------------ sanitiser
const DANGER = /<script|<iframe|<svg|<img|<object|<embed|<form|<style|<link|<meta|javascript:|vbscript:|data:|\bon\w+\s*=|\sstyle\s*=|srcdoc/i;
const VECTORS = [
  '<script>alert(1)</script>', '<SCRIPT SRC=//evil.example/x.js></SCRIPT>', '<scr<script>ipt>alert(1)</scr</script>ipt>', '<<script>script>alert(1)<</script>/script>',
  '<img src=x onerror=alert(1)>', '<img/src=x/onerror=alert(1)>', '<svg onload=alert(1)>', '<svg><script>alert(1)</script></svg>', '<math><mi xlink:href="javascript:alert(1)">x</mi></math>',
  '<p onclick="alert(1)">x</p>', '<p onmouseover=alert(1)>x</p>', '<a href="javascript:alert(1)">x</a>', '<a href="JaVaScRiPt:alert(1)">x</a>', '<a href=" javascript:alert(1)">x</a>', '<a href="java\tscript:alert(1)">x</a>',
  '<a href="&#106;avascript:alert(1)">x</a>', '<a href="&#x6A;avascript:alert(1)">x</a>', '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">x</a>', '<a href="vbscript:msgbox(1)">x</a>', '<a href="//evil.example/x">x</a>',
  '<a href=\'https://x.example/" onmouseover="alert(1)\'>x</a>', '<a href="https://x.example/" onclick="alert(1)">x</a>', '<iframe src="javascript:alert(1)"></iframe>', '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  '<object data="x.swf"></object>', '<embed src="x.swf">', '<form action="https://evil.example"><input name=a></form>', '<style>body{display:none}</style>', '<p style="position:fixed;top:0">x</p>',
  '<link rel=stylesheet href=//evil.example/x.css>', '<meta http-equiv=refresh content="0;url=//evil.example">', '<base href="//evil.example/">', '<textarea><script>alert(1)</script></textarea>', '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
  '<template><script>alert(1)</script></template>', '<!--[if IE]><script>alert(1)</script><![endif]-->', '<div class="ar" id="a b" onclick=alert(1)>x</div>', '<b>unclosed <i>tags', '</div></p></span>text', '1 < 2 > 0 & "quotes" \'single\'', '<a href="https://x.example/?a=1&amp;b=2">x</a>'
];
test('sanitiser: no dangerous markup survives any of the XSS vectors; output is stable (idempotent)', () => {
  for (const v of VECTORS) {
    const out = H.sanitize(v); assert.ok(!DANGER.test(out), 'dangerous output for ' + JSON.stringify(v) + ' -> ' + out);
    assert.equal(H.sanitize(out), out, 'sanitising twice changes nothing: ' + JSON.stringify(v));
    assert.ok(!/<[^>]*[<]/.test(out.replace(/&lt;/g, '')), 'no stray "<" inside a tag: ' + out);
  }
});
test('sanitiser: allowed formatting is kept, attributes are filtered, tags are balanced', () => {
  assert.equal(H.sanitize('<p class="ar note evil" id="ok-id" onclick="x()">مرحبًا <b>بك</b></p>'), '<p id="ok-id" class="ar note">مرحبًا <b>بك</b></p>');
  assert.equal(H.sanitize('<a href="https://example.com/?a=1&amp;b=2">x</a>'), '<a href="https://example.com/?a=1&amp;b=2" target="_blank" rel="noopener">x</a>');
  assert.equal(H.sanitize('<a href="mailto:a@b.co">m</a><a href="tel:+213555123456">t</a><a href="/privacy/">p</a><a href="#top">h</a>'), '<a href="mailto:a@b.co">m</a><a href="tel:+213555123456">t</a><a href="/privacy/">p</a><a href="#top">h</a>');
  assert.equal(H.sanitize('<a href="{{contact.email_link}}">mail</a>'), '<a href="{{contact.email_link}}">mail</a>', 'contact tokens survive');
  assert.equal(H.sanitize('<ul><li>a<li>b'), '<ul><li>a<li>b</li></li></ul>'); assert.equal(H.sanitize('</div>text'), 'text'); assert.equal(H.sanitize('a<br>b<hr>c'), 'a<br>b<hr>c');
  assert.equal(H.sanitize('1 < 2 > 0'), '1 &lt; 2 &gt; 0'); assert.equal(H.sanitize('<!-- hidden -->shown'), 'shown'); assert.equal(H.sanitize(''), ''); assert.equal(H.sanitize(null), ''); assert.equal(H.sanitize('x'.repeat(300000)).length, 200000, 'input is capped');
  assert.equal(H.sanitize('<table><tr><td>1</td></tr></table>'), '<table><tr><td>1</td></tr></table>');
  assert.equal(H.sanitize('a<script>alert(1)</script>b<style>x{color:red}</style>c<iframe>t</iframe>d<textarea>u</textarea>e<svg><g>v</g></svg>f'), 'abcdef', 'the CONTENT of script/style/iframe/textarea/svg is dropped too, not shown as text');
  assert.equal(H.sanitize('<script><script>x</script>y</script>z'), 'z', 'nested script elements are dropped as a whole');
});
test('URL rules: only http(s), mailto, tel, site-relative, anchors and contact tokens', () => {
  for (const u of ['https://example.com/a?b=1#c', 'http://example.com', 'mailto:a@b.co', 'tel:+213 555 123', '/contact/', '/#apps', '#top', '{{contact.email_link}}', '{{ contact.whatsapp_link }}']) assert.equal(H.safeUrl(u), u, u);
  for (const u of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', ' javascript:alert(1)', 'vbscript:x', 'data:text/html,x', '//evil.example', 'ftp://x', 'file:///etc/passwd', 'https://a b.com', 'https://x.com/"', "https://x.com/'", 'https://x.com/<', 'x.com', '\\\\evil\\x']) assert.equal(H.safeUrl(u), null, JSON.stringify(u));
  assert.equal(H.safeUrl(''), ''); assert.equal(H.safeUrl(null), '');
});
test('templates: data-if removes/keeps elements, tokens are HTML-escaped, slots replace text and links safely', () => {
  assert.equal(H.applyIf('<p data-if="a">A</p><p data-if="b">B</p><p>C</p>', k => k === 'a'), '<p>A</p><p>C</p>');
  assert.equal(H.applyIf('<div data-if="x"><div>in</div><p>out?</p></div><i>kept</i>', () => false), '<i>kept</i>', 'nested elements go with their parent');
  assert.equal(H.applyIf('<br data-if="x">after', () => false), 'after');
  assert.equal(H.applyTokens('<a href="{{ u }}">{{t}}</a>{{missing}}', k => ({ u: 'https://x/?a="1"&b=<2>', t: '<b>bold</b>' })[k]), '<a href="https://x/?a=&quot;1&quot;&amp;b=&lt;2&gt;">&lt;b&gt;bold&lt;/b&gt;</a>');
  const tpl = '<h1 class="ar" data-k="p.s.t01">افتراضي</h1><h1 class="en" data-k="p.s.t01">Default</h1><a href="/old" data-k-href="p.s.l01">go</a><img src="/a.png" data-k-src="p.s.i01" alt="">';
  const out = H.applySlots(tpl, (k, kind, lang) => ({ 'p.s.t01:text:ar': 'نص <جديد>', 'p.s.l01:href': 'https://example.com/?x=1&y=2', 'p.s.i01:src': '/assets/img/new.png' })[k + ':' + kind + (kind === 'text' ? ':' + lang : '')]);
  assert.ok(out.includes('>نص &lt;جديد&gt;</h1>'), 'slot text is escaped'); assert.ok(out.includes('>Default</h1>'), 'untouched language keeps its default'); assert.ok(out.includes('href="https://example.com/?x=1&amp;y=2"') && out.includes('src="/assets/img/new.png"'));
  assert.equal(H.applySlots(tpl, () => undefined), tpl, 'no overrides -> template unchanged');
});

// ------------------------------------------------------------------------------------------------ model validators
test('model: site settings (theme, sections, stats, media) are validated and merged', () => {
  const cur = { contact: { email: 'a@b.co' }, theme: { bg: '#000000' }, home_sections: [] };
  assert.deepEqual(M.normalizeSite({}, cur), cur, 'an empty update changes nothing');
  assert.throws(() => M.normalizeSite({ theme: { bg: 'red', bg2: '#000000', acc: '#000000', acc2: '#000000', gold: '#000000', ok: '#000000', txt: '#000000', mut: '#000000' } }, cur), /لون/);
  assert.throws(() => M.normalizeSite({ theme: { bg: '#00000' } }, cur), M.ValidationError);
  assert.throws(() => M.normalizeSite({ home_sections: [{ id: 'hero' }, { id: 'hero' }] }, cur), /قسم/); assert.throws(() => M.normalizeSite({ home_sections: [{ id: 'evil' }] }, cur), /قسم/);
  assert.deepEqual(M.normalizeSite({ home_sections: [{ id: 'news', visible: false }] }, cur).home_sections.map(s => s.id), ['news', 'hero', 'apps', 'about', 'services', 'support'], 'unlisted sections are appended, visible');
  assert.equal(M.normalizeSite({ api_url: 'https://api.example.test/some/path' }, cur).api_url, 'https://api.example.test', 'API URL is reduced to its origin');
  assert.equal(M.normalizeSite({ api_url: '' }, cur).api_url, ''); for (const bad of ['http://api.example.test', 'javascript:alert(1)', 'https://u:p@api.example.test']) assert.throws(() => M.normalizeSite({ api_url: bad }, cur), /API/);
  assert.equal(M.normalizeSite({ stats: Array.from({ length: 9 }, (_, i) => ({ n: String(i + 1), ar: 'x', en: 'y' })).concat([{ n: '', ar: 'dropped' }]) }, cur).stats.length, 6, 'at most 6 stats');
  assert.equal(M.normalizeSite({ demo_video: '/uploads/ab12cd34-demo.mp4' }, cur).demo_video, '/uploads/ab12cd34-demo.mp4'); assert.throws(() => M.normalizeSite({ demo_video: 'http://example.com/a.mp4' }, cur), /مسار/); assert.throws(() => M.normalizeSite({ demo_video: '/uploads/a.png' }, cur), /نوع/);
  assert.throws(() => M.normalizeSite({ demo_poster: '/uploads/../../etc/passwd.png' }, cur), /مسار/);
  assert.equal(M.num('12.7'), 13); assert.equal(M.num('abc', 5), 5); assert.equal(M.num(1e9), 9999); assert.equal(M.num(-1e9), -9999);
  assert.equal(M.normalizeApp({ slug: ' MyApp-1 ', name: 'x' }, [], null).slug, 'myapp-1', 'slugs are trimmed and lower-cased');
  assert.equal(M.normalizeMeta({ home: { title: { ar: 'ع', en: 'e' }, description: { ar: 'و', en: 'd' } }, evil: { title: {} } }, { x: 1 }).evil, undefined, 'unknown pages are ignored');
});

// ------------------------------------------------------------------------------------------------ store
test('store: edits are atomic, a failing edit changes nothing, snapshots are pruned to 30, a corrupt file is never silently reset', async t => {
  const d = tmp(t); const s = new Store(d, SEED); const f = n => path.join(d, 'content', n);
  const pubBefore = fs.readFileSync(f('published.json'), 'utf8');
  assert.throws(() => s.edit(x => { x.site.contact.email = 'half@done.test'; throw new Error('boom'); }), /boom/); assert.notEqual(s.draft().site.contact.email, 'half@done.test'); assert.equal(JSON.parse(fs.readFileSync(f('draft.json'), 'utf8')).site.contact.email === 'half@done.test', false);
  assert.equal(s.dirty(), false); s.edit(x => { x.site.contact.email = 'a@example.test'; }, 'tester'); assert.equal(s.dirty(), true); assert.equal(s.draft()._meta.updatedBy, 'tester'); assert.equal(fs.readFileSync(f('published.json'), 'utf8'), pubBefore, 'published.json untouched by edits');
  s.discard('tester'); assert.equal(s.dirty(), false); assert.equal(s.publish('x').changed, false, 'nothing to publish');
  for (let i = 0; i < 35; i++) { s.edit(x => { x.site.stats = [{ n: String(i), ar: 'a', en: 'b' }]; }); assert.equal(s.publish('loop').changed, true); await sleep(2); }
  const files = fs.readdirSync(path.join(d, 'content', 'versions')).filter(n => n.endsWith('.json')); assert.equal(files.length, 30, 'KEEP = 30'); assert.equal(s.versions().length, 30);
  const newest = s.versions()[0]; const snap = JSON.parse(fs.readFileSync(path.join(d, 'content', 'versions', newest.id + '.json'), 'utf8')); assert.equal(snap.content.site.stats[0].n, '33', 'a snapshot holds the content that was live BEFORE the publish');
  assert.equal(s.restore('../../x', 'u'), null); assert.equal(s.restore('nope-nope-nope', 'u'), null); const before = s.published().site.stats[0].n; assert.ok(s.restore(newest.id, 'u').snapshot); assert.equal(s.published().site.stats[0].n, '33'); assert.notEqual(before, '33');
  const again = new Store(d, SEED); assert.deepEqual(again.published().site.stats, s.published().site.stats, 'a fresh process reads exactly what was written');
  fs.writeFileSync(f('published.json'), '{"truncated": '); assert.throws(() => new Store(d, SEED), SyntaxError, 'a corrupt published.json stops the server instead of being replaced by the seed');
  assert.throws(() => new Store(tmp(t), path.join(d, 'missing-seed.json')), /seed/);
});

// ------------------------------------------------------------------------------------------------ users, sessions, throttling
test('users: roles/permissions matrix, ranks, legacy role migration, password policy, e-mail normalisation, constant-work verify, last-super-admin rule', async t => {
  const d = tmp(t); const u = new Users(d);
  for (const p of ['content:read', 'content:write', 'content:publish', 'versions:restore', 'stats:read', 'messages:read', 'messages:mark', 'messages:delete', 'audit:read', 'users:manage', 'backup:export', 'anything:else']) assert.equal(can('super_admin', p), true, 'super_admin ' + p);
  assert.deepEqual(['backup:export', 'storage:test'].map(p => can('admin', p)), [false, false], 'admin: no super-admin-only permissions'); assert.equal(can('admin', 'users:manage'), true); assert.equal(can('admin', 'deploy:run'), true);
  assert.deepEqual(['content:read', 'content:write', 'content:publish', 'media:write', 'stats:read'].map(p => can('editor', p)), [true, true, true, true, true]); assert.deepEqual(['versions:restore', 'messages:read', 'audit:read', 'users:manage', 'deploy:run', 'stats:export'].map(p => can('editor', p)), [false, false, false, false, false, false]);
  assert.deepEqual(['stats:read', 'stats:export', 'content:read'].map(p => can('analyst', p)), [true, true, true]); assert.deepEqual(['content:write', 'messages:read', 'users:manage'].map(p => can('analyst', p)), [false, false, false]);
  assert.deepEqual(['stats:read', 'content:read'].map(p => can('viewer', p)), [true, true]); assert.deepEqual(['stats:export', 'content:write', 'messages:read', 'media:write'].map(p => can('viewer', p)), [false, false, false, false]);
  assert.equal(can('hacker', 'content:read'), false); assert.equal(can(undefined, 'stats:read'), false); assert.equal(can('owner', 'content:read'), false, 'legacy names grant nothing by themselves'); assert.deepEqual(Object.keys(PERMS), ['super_admin', 'admin', 'editor', 'analyst', 'viewer']);
  assert.equal(outranks('admin', 'editor'), true); assert.equal(outranks('admin', 'admin'), false); assert.equal(outranks('admin', 'super_admin'), false); assert.equal(outranks('super_admin', 'super_admin'), true); assert.equal(outranks('viewer', 'viewer'), false);
  for (const [pw, em] of [['short', 'a@b.co'], ['x'.repeat(201), 'a@b.co'], ['A@B.CO-long-enough', 'a@b.co-long-enough'], [undefined, 'a@b.co'], [12345678901, 'a@b.co']]) assert.throws(() => checkPassword(pw, pw === 'A@B.CO-long-enough' ? 'a@b.co-long-enough' : em), UserError);
  const o = await u.create({ email: '  Owner@Example.TEST ', name: '', role: 'super_admin', password: 'Tr0ub4dor&3-long' }); assert.equal(o.email, 'owner@example.test'); assert.equal(o.name, 'owner', 'name defaults to the e-mail prefix'); assert.ok(o.salt.length === 32 && o.hash.length === 128 && o.hash !== 'Tr0ub4dor&3-long'); assert.ok(!JSON.stringify(u.list()).includes(o.hash));
  assert.equal(u.byEmail('OWNER@example.test').id, o.id);
  assert.equal((await u.verify('Owner@Example.test', 'Tr0ub4dor&3-long')).id, o.id); assert.equal(await u.verify('owner@example.test', 'wrong'), null); assert.equal(await u.verify('nobody@example.test', 'Tr0ub4dor&3-long'), null); assert.equal(await u.verify('owner@example.test', ''), null); assert.equal(await u.verify('owner@example.test', undefined), null);
  const o2 = await u.create({ email: 'o2@example.test', name: 'Two', role: 'super_admin', password: 'Tr0ub4dor&3-long' }); const ed = await u.create({ email: 'ed@example.test', name: 'Ed', role: 'editor', password: 'Tr0ub4dor&3-long' });
  assert.equal(u.update(o2.id, { disabled: true }).after.disabled, true, 'with two super admins one may be disabled'); assert.throws(() => u.update(o.id, { disabled: true }), e => e.code === 'last-owner' && e.status === 409);
  assert.equal(await u.verify('o2@example.test', 'Tr0ub4dor&3-long'), null, 'a disabled account cannot sign in even with the right password');
  assert.throws(() => u.update(o.id, { role: 'editor' }), /Super Admin/); assert.equal(u.update(ed.id, { role: 'analyst', name: ' New Name ' }).after.name, 'New Name'); assert.throws(() => u.update('u-nope', {}), e => e.status === 404);
  assert.throws(() => u.update(ed.id, { role: 'owner' }), UserError, 'legacy role names cannot be assigned');
  assert.deepEqual(new Users(d).list().map(x => x.email).sort(), ['ed@example.test', 'o2@example.test', 'owner@example.test'], 'persisted to users.json');
  assert.ok(!Object.keys(u.list()[0]).some(k => /hash|salt|kdf/.test(k)), 'list() never exposes credentials');
  // v3 data: owner → super_admin, moderator → viewer, migrated once on load
  const d2 = tmp(t); fs.writeFileSync(path.join(d2, 'users.json'), JSON.stringify({ users: [{ id: 'u-a', email: 'a@example.test', role: 'owner' }, { id: 'u-b', email: 'b@example.test', role: 'moderator' }, { id: 'u-c', email: 'c@example.test', role: 'editor' }] }));
  assert.deepEqual(new Users(d2).list().map(x => x.role), ['super_admin', 'viewer', 'editor']); assert.match(fs.readFileSync(path.join(d2, 'users.json'), 'utf8'), /super_admin/);
});
test('users: first owner comes only from the environment, once; no environment -> nobody', async t => {
  const d = tmp(t); const u = new Users(d); const logs = [];
  assert.equal(await u.bootstrap({}, { warn: m => logs.push(m), log() {} }, ''), false); assert.equal(u.count(), 0); assert.ok(logs.some(m => /ADMIN_PASSWORD/.test(m)));
  assert.equal(await u.bootstrap({ ADMIN_PASSWORD: 'long-enough-pw!' }, QUIET, ''), false, 'a password without any e-mail creates nothing'); assert.equal(await u.bootstrap({ ADMIN_EMAIL: 'o@example.test' }, QUIET, ''), false, 'an e-mail without a password creates nothing');
  assert.equal(await u.bootstrap({ ADMIN_PASSWORD: 'long-enough-pw!' }, QUIET, 'contact@example.test'), true, 'legacy deployments: the contact e-mail is the fallback login'); assert.equal(u.list()[0].email, 'contact@example.test');
  assert.equal(await u.bootstrap({ ADMIN_EMAIL: 'other@example.test', ADMIN_PASSWORD: 'another-long-pw!' }, QUIET, ''), false, 'never a second bootstrap'); assert.equal(u.count(), 1);
});
test('sessions: only hashes are stored; idle and absolute expiry; per-user revocation keeps the current session', async t => {
  const d = tmp(t); const s = new Sessions(d, { idleMs: 120, maxMs: 400 }); const id = s.create('u1', '203.0.113.77', 'UA'); assert.ok(id.length >= 40); assert.ok(s.get(id));
  const file = fs.readFileSync(path.join(d, 'sessions.json'), 'utf8'); assert.ok(!file.includes(id) && !file.includes('203.0.113.77') && file.includes('203.0.113.0'), 'hash only + truncated IP');
  assert.equal(s.get(id.slice(0, 10)), null); assert.equal(s.get('x'.repeat(200)), null); assert.equal(s.get(''), null); assert.equal(s.get(null), null);
  await sleep(160); assert.equal(s.get(id), null, 'idle timeout'); assert.equal(s.countUser('u1'), 0, 'expired sessions are removed');
  const a = s.create('u2'), b = s.create('u2'), c = s.create('u3'); assert.equal(s.countUser('u2'), 2); assert.equal(s.destroyUser('u2', a), 1); assert.ok(s.get(a)); assert.equal(s.get(b), null); assert.ok(s.get(c)); assert.equal(s.destroyUser('u2'), 1); assert.equal(s.get(a), null);
  const e = s.create('u4'); for (let i = 0; i < 4; i++) { await sleep(90); s.get(e); }   // kept alive by activity ...
  s.m.forEach(v => { v.last = Date.now(); }); await sleep(100); assert.equal(s.get(e), null, '... but never beyond the absolute lifetime');
  const r = new Sessions(d, { idleMs: 5000, maxMs: 5000 }); const k = r.create('u9'); r.flush(); assert.ok(new Sessions(d, { idleMs: 5000, maxMs: 5000 }).get(k), 'sessions survive a restart'); assert.equal(new Sessions(d, { idleMs: 1, maxMs: 1 }).countUser('u9'), 0, 'stale entries are dropped when loading');
});
test('login throttle: locks after 5 failures, unlocks later, success clears, one account cannot be hammered from many addresses', async () => {
  const th = new LoginThrottle({ max: 5, lockMs: 80, maxEmail: 8 });
  for (let i = 0; i < 4; i++) { th.fail('1.1.1.1', 'a@x.co'); assert.equal(th.check('1.1.1.1', 'a@x.co').locked, false); } th.fail('1.1.1.1', 'a@x.co'); const l = th.check('1.1.1.1', 'a@x.co'); assert.equal(l.locked, true); assert.ok(l.retryAfter >= 1);
  assert.equal(th.check('2.2.2.2', 'b@x.co').locked, false, 'other users/addresses are unaffected'); await sleep(110); assert.equal(th.check('1.1.1.1', 'a@x.co').locked, false, 'the lock expires');
  th.fail('3.3.3.3', 'c@x.co'); th.fail('3.3.3.3', 'c@x.co'); th.ok('3.3.3.3', 'c@x.co'); for (let i = 0; i < 4; i++) th.fail('3.3.3.3', 'c@x.co'); assert.equal(th.check('3.3.3.3', 'c@x.co').locked, false, 'a successful sign-in resets the per-address counter');
  for (let i = 0; i < 8; i++) th.fail('9.9.9.' + i, 'victim@x.co'); assert.equal(th.check('8.8.8.8', 'victim@x.co').locked, true, 'distributed guessing locks the account itself');
  const rl = new RateLimiter(); assert.deepEqual([1, 2, 3, 4].map(() => rl.hit('k', 3, 60000)), [true, true, true, false]); assert.equal(rl.hit('other', 3, 60000), true); const fast = new RateLimiter(); fast.hit('w', 1, 30); assert.equal(fast.hit('w', 1, 30), false); await sleep(45); assert.equal(fast.hit('w', 1, 30), true, 'the window slides');
});

// ------------------------------------------------------------------------------------------------ uploads, tracking, audit, util
test('upload sniffing recognises real signatures only', () => {
  const b = (...x) => Buffer.from(x), pad = n => Buffer.alloc(n, 1), cat = (...x) => Buffer.concat(x);
  assert.equal(sniff(cat(b(0xff, 0xd8, 0xff), pad(20)), pad(0)), 'jpg'); assert.equal(sniff(cat(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), pad(20)), pad(0)), 'png'); assert.equal(sniff(cat(Buffer.from('GIF89a'), pad(20)), pad(0)), 'gif'); assert.equal(sniff(cat(Buffer.from('GIF87a'), pad(20)), pad(0)), 'gif');
  assert.equal(sniff(cat(Buffer.from('RIFF'), pad(4), Buffer.from('WEBP'), pad(8)), pad(0)), 'webp'); assert.equal(sniff(cat(Buffer.from('RIFF'), pad(4), Buffer.from('WAVE'), pad(8)), pad(0)), null, 'RIFF but not WebP'); assert.equal(sniff(cat(pad(4), Buffer.from('ftypmp42'), pad(8)), pad(0)), 'mp4'); assert.equal(sniff(cat(b(0x1a, 0x45, 0xdf, 0xa3), pad(20)), pad(0)), 'webm');
  assert.equal(sniff(cat(b(0x50, 0x4b, 3, 4), pad(10), Buffer.from('AndroidManifest.xml')), pad(0)), 'apk'); assert.equal(sniff(cat(b(0x50, 0x4b, 3, 4), pad(10)), cat(pad(5), Buffer.from('AndroidManifest.xml'))), 'apk', 'manifest found in the tail of a big file'); assert.equal(sniff(cat(b(0x50, 0x4b, 3, 4), pad(30)), pad(0)), 'zip');
  for (const x of [Buffer.from('MZ' + 'x'.repeat(30)), Buffer.from('<?php echo 1; ?>'), Buffer.from('<html><script>alert(1)</script></html>'), Buffer.from('%PDF-1.7 ....'), Buffer.from('#!/bin/sh\nrm -rf /'), Buffer.alloc(0), Buffer.alloc(2)]) assert.equal(sniff(x, Buffer.alloc(0)), null);
});
test('tracking: bot detection, beacon validation, cookieless daily visitor hash, no IP or user agent stored, country from the proxy header', async t => {
  const d = tmp(t); const tr = new Tracker(d); const ev = () => fs.existsSync(path.join(d, 'events.jsonl')) ? fs.readFileSync(path.join(d, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map(JSON.parse) : [];
  for (const ua of ['Googlebot/2.1', 'bingbot', 'Mozilla/5.0 (compatible; AhrefsBot/7.0)', 'curl/8.0', 'Wget/1.21', 'python-requests/2.31', 'HeadlessChrome/126', 'Lighthouse', 'Slackbot-LinkExpanding', 'Twitterbot', 'Mozilla/5.0 Spider', 'Link Preview', '', undefined]) assert.equal(tr.isBot(ua), true, String(ua));
  for (const ua of ['Mozilla/5.0 (Linux; Android 14) Chrome/126 Mobile Safari/537.36', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1', 'Mozilla/5.0 (Windows NT 10.0) Firefox/127.0']) assert.equal(tr.isBot(ua), false, String(ua));
  const UA = 'Mozilla/5.0 (Linux; Android 14) Chrome/126 Mobile Safari/537.36';
  assert.equal(tr.fromBeacon('not json', UA, '1.2.3.4', {}), false); assert.equal(tr.fromBeacon('null', UA, '1.2.3.4', {}), false); assert.equal(tr.fromBeacon('{"t":"zzz"}', UA, '1.2.3.4', {}), false);
  assert.equal(tr.fromBeacon('{"t":"pv","v":"client-id","s":"s","p":"/","r":"not a url","l":"fr"}', UA, '1.2.3.4', { 'cf-ipcountry': 'dz' }), true);
  await new Promise(r => setTimeout(r, 60)); const e = ev(); assert.equal(e.length, 1); assert.equal(e[0].cc, 'DZ'); assert.equal(e[0].m, 'm'); assert.equal(e[0].b, 'Chrome'); assert.equal(e[0].o, 'Android'); assert.equal(e[0].l, 'fr'); assert.equal(e[0].r, '');
  assert.notEqual(e[0].v, 'client-id', 'client-supplied identifiers are ignored'); assert.match(e[0].v, /^[a-f0-9]{16}$/);
  assert.ok(!JSON.stringify(e).includes('1.2.3.4') && !JSON.stringify(e).includes('Chrome/126'), 'neither the IP nor the user agent is stored');
  assert.equal(tr.fromBeacon(JSON.stringify({ t: 'pv', p: '/' + 'z'.repeat(500), u: 'Q'.repeat(90), r: 'https://news.example/' + 'a'.repeat(300) + '?email=x@y.z' }), UA, '1.2.3.4', {}), true); await new Promise(r => setTimeout(r, 60));
  const big = ev()[1]; assert.ok(big.p.length <= 150 && big.u.length <= 40 && big.r.length <= 120, 'fields are clipped'); assert.ok(!big.r.includes('email'), 'referrer query strings are dropped');
  assert.equal(ev()[0].v, ev()[1].v, 'same visitor on the same day'); assert.equal(ev()[0].s, ev()[1].s, 'same session within 30 minutes');
  const day1 = tr.ids('1.2.3.4', UA, Date.parse('2026-01-01T10:00:00Z')).v, day2 = tr.ids('1.2.3.4', UA, Date.parse('2026-01-02T10:00:00Z')).v;
  assert.notEqual(day1, day2, 'the salt rotates daily: no cross-day tracking'); assert.ok(!fs.readFileSync(path.join(d, 'analytics-salt.json'), 'utf8').includes('2026-01-01'), 'the previous salt is destroyed');
  // vitals + search + clicks are aggregated; ranges and comparison
  for (const b of [{ t: 'vit', m: { lcp: 1800, cls: 0.02, inp: 120, ttfb: 300 } }, { t: 'search', q: 'TikBoz Download', c: 2 }, { t: 'clk', h: 'https://play.google.com/x', a: 'tikboz', s: 'play', n: 'Google Play' }, { t: 'ev', n: 'contact' }]) tr.fromBeacon(JSON.stringify(b), UA, '5.6.7.8', {});
  await new Promise(r => setTimeout(r, 60));
  const s = tr.stats({ days: 7, compare: true });
  assert.equal(s.pv, 2); assert.equal(s.visitors, 2); assert.equal(s.vitals.lcp.p75, 1800); assert.equal(s.vitals.lcp.rating, 'good'); assert.equal(s.searches['tikboz download'], 1); assert.equal(s.stores['tikboz:play'], 1); assert.equal(s.events.contact, 1);
  assert.equal(s.previous.visitors, 0); assert.ok(Array.isArray(s.alerts)); assert.equal(Object.keys(s.days).length, 8, 'every day of the range is present');
  const csv = tr.csv({ days: 7 }); assert.ok(csv.startsWith('\ufeffWHSTO analytics')); assert.match(csv, /\r\nvisitors,2\r\n/); assert.ok(!csv.includes('1.2.3.4'));
  tr.fromBeacon(JSON.stringify({ t: 'search', q: '=HYPERLINK("http://x")' }), UA, '5.6.7.8', {}); await new Promise(r => setTimeout(r, 60));
  assert.ok(tr.csv({ days: 7 }).includes("\"'=hyperlink"), 'CSV formula injection is neutralised');
  // retention
  fs.appendFileSync(path.join(d, 'events.jsonl'), JSON.stringify({ t: 'pv', ts: Date.now() - 500 * 864e5, p: '/old' }) + '\n');
  assert.equal(tr.prune(), 1); assert.ok(!fs.readFileSync(path.join(d, 'events.jsonl'), 'utf8').includes('/old'));
});
test('audit diff reports readable changes (added / removed / reordered / nested) and respects the cap', () => {
  assert.deepEqual(diff({ a: 1 }, { a: 1 }), []); assert.deepEqual(diff({ a: { b: 'x' } }, { a: { b: 'y' } }), [{ p: 'a.b', b: 'x', a: 'y' }]);
  const A = [{ id: 'one', n: 1 }, { id: 'two', n: 2 }], B = [{ id: 'two', n: 3 }, { id: 'three', n: 4 }];
  assert.deepEqual(diff({ apps: A }, { apps: B }), [{ p: 'apps[one]', b: '-', a: '' }, { p: 'apps[two].n', b: '2', a: '3' }, { p: 'apps[three]', b: '', a: '+' }]); assert.deepEqual(diff({ apps: A }, { apps: A.slice().reverse() }), [{ p: 'apps (order)', b: '', a: '' }]);
  assert.equal(diff({ s: 'x'.repeat(300) }, { s: 'y' })[0].b.length, 88, 'long values are shortened'); const many = {}, other = {}; for (let i = 0; i < 40; i++) { many['k' + i] = i; other['k' + i] = i + 1; } assert.equal(diff(many, other).length, 12); assert.equal(diff(many, other, 5).length, 5);
});
test('helpers: truncated IPs, safe path joins, cookies, atomic JSON files, contact tokens', t => {
  for (const [ip, want] of [['203.0.113.77', '203.0.113.0'], ['::ffff:203.0.113.77', '203.0.113.0'], ['2001:db8:85a3:8d3:1319:8a2e:370:7348', '2001:db8:85a3::'], ['', ''], [undefined, ''], ['not-an-ip', '']]) assert.equal(U.truncIp(ip), want, String(ip));
  const base = path.join(os.tmpdir(), 'whsto-base'); assert.equal(HTTP.safeJoin(base, 'a/b.png'), path.join(base, 'a', 'b.png')); for (const bad of ['../x', 'a/../../x', '%2e%2e/x', '..%2fx', '.hidden', 'a/.hidden', 'a\\b', '%00', 'a%00b', '%ZZ', '']) assert.equal(HTTP.safeJoin(base, bad), null, JSON.stringify(bad));
  assert.deepEqual(HTTP.cookies({ headers: { cookie: 'a=1; wsid=abc.def; b=x=y' } }), { a: '1', wsid: 'abc.def', b: 'x=y' }); assert.deepEqual(HTTP.cookies({ headers: {} }), {});
  const d = tmp(t); const f = path.join(d, 'sub', 'x.json'); U.writeJson(f, { a: 1 }); assert.deepEqual(U.readJson(f, null), { a: 1 }); assert.deepEqual(fs.readdirSync(path.join(d, 'sub')), ['x.json'], 'no temp file left'); assert.equal(U.readJson(path.join(d, 'none.json'), 'fallback'), 'fallback'); fs.writeFileSync(f, '{bad'); assert.throws(() => U.readJson(f, null), SyntaxError);
  assert.equal(U.safeEq('abc', 'abc'), true); assert.equal(U.safeEq('abc', 'abd'), false); assert.equal(U.esc('<a href="x">\'&'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  const tok = c => contactTokens(c); assert.equal(tok({ whatsapp: '+213 555 12 34 56' })['contact.whatsapp_link'], 'https://wa.me/213555123456'); assert.equal(tok({ whatsapp: 'https://wa.me/213555123456' })['contact.whatsapp_link'], 'https://wa.me/213555123456'); assert.equal(tok({})['contact.whatsapp_link'], ''); assert.equal(tok({ email: 'a@b.co' })['contact.email_link'], 'mailto:a@b.co'); assert.equal(tok({})['contact.email_link'], '');
  assert.equal(tok({ tiktok: 'https://www.tiktok.com/@whsto.official' })['contact.tiktok_handle'], '@whsto.official'); assert.equal(tok({ instagram: 'https://www.instagram.com/whsto.official/?hl=en' })['contact.instagram_handle'], '@whsto.official'); assert.equal(tok({ facebook: 'https://www.facebook.com/whsto.official' })['contact.facebook_handle'], '@whsto.official');
  assert.deepEqual(Object.keys(publicContact({ site: { contact: { email: 'a@b.co' } }, _meta: { publishedAt: 5 } })), ['email', 'whatsapp', 'whatsapp_link', 'tiktok', 'instagram', 'facebook', 'updated_at']); assert.equal(publicContact({ site: {} }).updated_at, null);
});

// ------------------------------------------------------------------------------------------------ legacy import (existing deployments keep their data)
const LEGACY = {
  config: {
    contact: { email: 'old-owner@example.test', whatsapp: '+213 555 000 111', tiktok: 'not a url' }, social: { instagram: 'https://www.instagram.com/old.handle/' },
    stats: [{ n: '10K+', ar: 'مستخدم TikBoost', en: 'TikBoost users' }, { n: '', ar: 'x', en: 'y' }],
    status: { tikboost: { ar: 'الإصدار 1.2.3', en: 'Version 1.2.3' }, warhex: { ar: 'قريبًا', en: 'Soon' }, unknownapp: { ar: 'x', en: 'y' } },
    stores: { tikboost: { play: 'https://play.google.com/store/apps/details?id=com.example.old', apk: '/uploads/old-build.apk', ios: 'https://apple.example/app' }, socialnova: { play: 'http://insecure.example/play', apk: 'javascript:alert(1)' } }
  },
  pages: {
    '/tikboost/': { extra: { buttons: [{ l: 'TikBoost promo', u: 'https://example.com/promo' }, { l: 'bad', u: 'javascript:alert(1)' }], videos: [{ u: '/uploads/promo.mp4', poster: '/uploads/promo.png' }], images: [{ u: '/uploads/shot1.png' }], text: 'free text' }, items: { 'a': 1, 'b': 2 } },
    '/': { extra: { buttons: [{ l: 'Home extra', u: '/contact/' }] } }, '/gone/': { extra: { buttons: [{ l: 'x', u: 'https://example.com' }] } }
  }
};
test('legacy import: contact, stats, statuses, store links, extra buttons and videos carry over; nothing unsafe; everything unmapped is reported', () => {
  const seed = JSON.parse(fs.readFileSync(SEED, 'utf8')); const nButtons = seed.buttons.length; const rep = mergeLegacy(seed, JSON.parse(JSON.stringify(LEGACY)));
  assert.equal(seed.site.contact.email, 'old-owner@example.test'); assert.equal(seed.site.contact.whatsapp, '+213 555 000 111'); assert.equal(seed.site.contact.instagram, 'https://www.instagram.com/old.handle/');
  assert.equal(seed.site.contact.tiktok, JSON.parse(fs.readFileSync(SEED, 'utf8')).site.contact.tiktok, 'an invalid old value never replaces a good one'); assert.ok(rep.skipped.some(s => s.startsWith('contact.tiktok')));
  assert.deepEqual(seed.site.stats, [{ n: '10K+', ar: 'مستخدم TIKBOZ', en: 'TIKBOZ users' }], 'old brand name is rewritten in imported text');
  const tz = seed.apps.find(a => a.id === 'tikboz'); assert.equal(tz.version, '1.2.3'); assert.equal(tz.status.en, 'Version 1.2.3'); assert.equal(tz.play_url, 'https://play.google.com/store/apps/details?id=com.example.old'); assert.equal(tz.apk_url, '/uploads/old-build.apk'); assert.equal(tz.video, '/uploads/promo.mp4'); assert.equal(tz.video_poster, '/uploads/promo.png'); assert.ok(tz.screenshots.includes('/uploads/shot1.png'));
  const sn = seed.apps.find(a => a.id === 'socialnova'); assert.equal(sn.play_url, '', 'http:// Play links are refused'); assert.equal(sn.apk_url, ''); assert.ok(rep.skipped.some(s => /socialnova\.apk/.test(s)) && rep.skipped.some(s => /socialnova\.play/.test(s)));
  assert.equal(seed.buttons.length, nButtons + 2, 'the 2 valid extra buttons were added; the javascript: one was refused'); const nb = seed.buttons.find(b => b.label.ar === 'TIKBOZ promo'); assert.ok(nb && nb.scope === 'app:tikboz' && nb.mode === 'new' && nb.url === 'https://example.com/promo'); const hb = seed.buttons.find(b => b.label.ar === 'Home extra'); assert.ok(hb && hb.scope === 'home' && hb.mode === 'same');
  assert.ok(rep.skipped.some(s => /button bad/.test(s))); assert.ok(rep.notMigrated.some(s => /stores\.tikboost\.ios/.test(s))); assert.ok(rep.notMigrated.some(s => /\/gone\//.test(s))); assert.ok(rep.notMigrated.some(s => /extra text/.test(s))); assert.ok(rep.notMigrated.some(s => /2 inline text/.test(s)));
  assert.equal(seed.apps.find(a => a.id === 'warhex').status.en, 'Soon'); assert.deepEqual(mergeLegacy(JSON.parse(fs.readFileSync(SEED, 'utf8')), {}).imported, [], 'an empty legacy file changes nothing');
});
test('legacy import at boot: an existing DATA_DIR/content.json is imported once, backed up, never modified; corrupt legacy files cannot block the start', async t => {
  const d = tmp(t); const legacyText = JSON.stringify(LEGACY, null, 2); fs.writeFileSync(path.join(d, 'content.json'), legacyText);
  const srv = await start({ dataDir: d }); const anon = srv.client();
  assert.equal(srv.S.store.published().site.contact.email, 'old-owner@example.test'); assert.equal(fs.readFileSync(path.join(d, 'content.json'), 'utf8'), legacyText, 'the old file is untouched'); assert.equal(fs.readFileSync(path.join(d, 'content.legacy.backup.json'), 'utf8'), legacyText, 'and a copy is kept');
  const rep = JSON.parse(fs.readFileSync(path.join(d, 'legacy-import-report.json'), 'utf8')); assert.ok(rep.imported.length > 5 && rep.notMigrated.length > 0 && rep.at);
  assert.ok((await anon.get('/')).text.includes('mailto:old-owner@example.test'), 'the public site shows the imported contact'); assert.equal((await anon.get('/api/public/site-contact')).json.email, 'old-owner@example.test');
  const o = srv.client(); await o.login(); assert.equal((await o.put('/api/admin/site', { contact: { email: 'edited@example.test' } })).status, 200); assert.equal((await o.post('/api/admin/publish', { confirm: true })).status, 200); await srv.close();
  const again = await start({ dataDir: d }); assert.equal(again.S.store.published().site.contact.email, 'edited@example.test', 'a restart never re-imports over later edits'); await again.close();
  const d2 = tmp(t); fs.writeFileSync(path.join(d2, 'content.json'), '{corrupt'); const s2 = await start({ dataDir: d2 }); assert.equal((await s2.client().get('/')).status, 200, 'a corrupt legacy file is skipped, the site starts with the seed'); assert.ok(s2.S.store.published().site.contact.email); assert.equal(fs.readFileSync(path.join(d2, 'content.json'), 'utf8'), '{corrupt'); await s2.close();
});

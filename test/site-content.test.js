'use strict';
// Content management against the REAL server over HTTP: contact e-mail / WhatsApp propagation, draft vs published,
// preview, persistence across restarts, apps, buttons, news, banners, legal pages, text slots, versions, discard.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { OWNER, start, owner } = require('./helpers');

const boot = async (t, opts) => { const srv = await start(opts); t.after(async () => { await srv.close(); srv.cleanup(); }); return srv; };
const ok = (r, s = 200) => { assert.equal(r.status, s, 'expected ' + s + ' got ' + r.status + ': ' + String(r.text).slice(0, 300)); return r; };
const bad = async (p, needle) => { const r = await p; assert.equal(r.status, 400, 'expected 400 got ' + r.status + ': ' + String(r.text).slice(0, 200)); assert.ok(r.json && r.json.ok === false); if (needle) assert.ok(r.json.error.includes(needle), r.json.error + ' should mention ' + needle); return r; };
const publish = async o => ok(await o.post('/api/admin/publish', { confirm: true }));
const FULL = { email: 'support@example.test', whatsapp: '+213 555 12 34 56', tiktok: 'https://www.tiktok.com/@example.test', instagram: 'https://www.instagram.com/example.test/', facebook: 'https://www.facebook.com/example.test' };
const WA_LINK = 'https://wa.me/213555123456';
const APP = { slug: 'demo-app', name: 'Demo App', tagline: { ar: 'تطبيق تجريبي', en: 'Demo tagline' }, description: { ar: 'وصف التطبيق', en: 'Demo description' }, category: 'tools', version: '1.0.0', status: { ar: 'متاح', en: 'Available' }, url_mode: 'apps' };

test('contact e-mail / WhatsApp / social: edit -> draft only -> preview -> publish -> every place on the site (mandatory tests 18 and 19)', async t => {
  const srv = await boot(t); const o = await owner(srv); const anon = srv.client();
  const old = srv.S.store.published().site.contact; assert.ok(old.email, 'the seed carries the real contact e-mail');
  const pages = ['/', '/contact/', '/privacy/', '/terms/', '/tikboz/', '/tikboz/privacy/', '/tikboz/terms/'];
  const text = async (c, p) => ok(await c.get(p)).text;
  for (const p of pages) assert.ok((await text(anon, p)).includes(old.email) || p === '/terms/' || p === '/tikboz/terms/' || p === '/tikboz/', 'baseline: ' + p);   // tikboz pages show it through buttons/legal cards, checked below
  assert.ok((await text(anon, '/')).includes('mailto:' + old.email));

  // 1) the edit only touches the DRAFT
  const r = ok(await o.put('/api/admin/site', { contact: FULL })); assert.equal(r.json.dirty, true); assert.equal(r.json.site.contact.email, FULL.email);
  assert.equal(srv.S.store.published().site.contact.email, old.email, 'published content is untouched');
  assert.ok(!(await text(anon, '/')).includes(FULL.email), 'visitors still see the old value');
  assert.equal(ok(await anon.get('/api/public/site-contact')).json.email, old.email);

  // 2) preview: only for signed-in editors, shows the draft, not indexable, links stay inside the preview
  const noAuth = await anon.get('/preview/'); assert.equal(noAuth.status, 302); assert.equal(noAuth.headers.get('location'), '/admin/');
  const pv = ok(await o.get('/preview/')); assert.ok(pv.text.includes('mailto:' + FULL.email)); assert.ok(pv.text.includes('معاينة المسودة')); assert.match(pv.headers.get('x-robots-tag') || '', /noindex/); assert.match(pv.headers.get('cache-control') || '', /no-store/);
  assert.ok(pv.text.includes('href="/preview/contact/"'), 'internal links stay in the preview');
  assert.ok(ok(await o.get('/preview/contact/')).text.includes(FULL.email));

  // 3) publish (needs confirm) -> everywhere at once
  assert.equal((await o.post('/api/admin/publish', {})).status, 400, 'publishing needs an explicit confirmation');
  const pubr = await publish(o); assert.ok(pubr.json.snapshot && pubr.json.publishedAt);
  for (const p of pages) { const h = await text(anon, p); assert.ok(!h.includes(old.email), p + ' must not keep the old e-mail'); }
  const home = await text(anon, '/');
  assert.ok(home.includes('href="mailto:' + FULL.email + '"') && home.includes('>' + FULL.email + '<'), 'home: footer e-mail');
  assert.ok(home.includes('href="' + WA_LINK + '"'), 'home: WhatsApp link built from the number');
  assert.ok(home.includes('@example.test'), 'home: social handles');
  const contact = await text(anon, '/contact/'); assert.ok(contact.includes('href="mailto:' + FULL.email + '"') && contact.includes('href="' + WA_LINK + '"') && contact.includes('href="' + FULL.tiktok + '"') && contact.includes('href="' + FULL.instagram + '"') && contact.includes('href="' + FULL.facebook + '"'), 'contact page');
  const footer = (await text(anon, '/')).match(/<div class="soc" id="soc">([\s\S]*?)<\/div>/); assert.ok(footer, 'footer social block'); assert.ok(footer[1].includes(WA_LINK) && footer[1].includes(FULL.tiktok) && footer[1].includes(FULL.instagram) && footer[1].includes(FULL.facebook), 'footer');
  const tz = await text(anon, '/tikboz/'); assert.ok(tz.includes('href="mailto:' + FULL.email + '"'), 'app page: support button + legal card use the token');
  for (const p of ['/privacy/', '/tikboz/privacy/']) assert.ok((await text(anon, p)).includes(FULL.email), 'policy ' + p + ' uses {{contact.email}}');
  assert.ok(home.includes('"email":"' + FULL.email + '"') && home.includes(FULL.facebook), 'schema.org Organization data');
  const cfg = await text(anon, '/js/config.js'); assert.ok(cfg.includes(FULL.email) && cfg.includes(FULL.tiktok), 'legacy config.js shim');
  // the endpoint the mobile app reads
  const api = ok(await anon.get('/api/public/site-contact')); assert.equal(api.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual({ ...api.json, updated_at: 0 }, { ok: true, email: FULL.email, whatsapp: FULL.whatsapp, whatsapp_link: WA_LINK, tiktok: FULL.tiktok, instagram: FULL.instagram, facebook: FULL.facebook, updated_at: 0 });
  assert.ok(api.json.updated_at > 0);
  assert.equal((await anon.raw('OPTIONS', '/api/public/site-contact')).status, 204);
  assert.equal((await ok(await o.get('/api/admin/dashboard'))).json.dirty, false);

  // 4) the new value survives a restart of the process (mandatory test 19)
  await srv.close();
  const again = await start({ dataDir: srv.dataDir }); t.after(() => again.close());
  const a2 = again.client(); assert.ok((await text(a2, '/')).includes(FULL.email)); assert.ok((await text(a2, '/contact/')).includes(WA_LINK));
  assert.equal(again.S.store.dirty(), false); assert.equal(ok(await a2.get('/api/public/site-contact')).json.email, FULL.email);
  const o2 = await owner(again); assert.equal(ok(await o2.get('/api/admin/content')).json.draft.site.contact.email, FULL.email, 'the panel loads the saved value after the restart');
});

test('an empty channel disappears everywhere instead of showing a placeholder', async t => {
  const srv = await boot(t); const o = await owner(srv); const anon = srv.client();
  ok(await o.put('/api/admin/site', { contact: { ...FULL, whatsapp: '', tiktok: '' } })); await publish(o);
  for (const p of ['/', '/contact/']) { const h = ok(await anon.get(p)).text; assert.ok(!h.includes('wa.me'), p + ': no WhatsApp card or icon'); assert.ok(!h.includes('tiktok.com'), p + ': no TikTok'); assert.ok(h.includes(FULL.email), p + ': e-mail stays'); }
  const api = ok(await anon.get('/api/public/site-contact')).json; assert.equal(api.whatsapp, ''); assert.equal(api.whatsapp_link, ''); assert.equal(api.tiktok, '');
  ok(await o.put('/api/admin/site', { contact: { ...FULL, email: '' } })); await publish(o);
  const h = ok(await anon.get('/contact/')).text; assert.ok(!h.includes('mailto:'), 'no empty mailto link'); assert.ok(!/href=""/.test(h), 'no empty hrefs');
  assert.ok(!ok(await anon.get('/')).text.includes('"email"'), 'schema.org data has no empty e-mail');
  assert.equal(ok(await anon.get('/api/public/site-contact')).json.email, '');
});

test('contact values are validated on the server; a rejected edit changes nothing', async t => {
  const srv = await boot(t); const o = await owner(srv); const before = JSON.stringify(srv.S.store.draft());
  const put = c => o.put('/api/admin/site', { contact: Object.assign({}, FULL, c) });
  await bad(put({ email: 'not-an-email' }), 'البريد');
  await bad(put({ email: 'a b@example.test' }), 'البريد');
  await bad(put({ email: 'x@example.test"><script>' }), 'البريد');
  await bad(put({ whatsapp: 'call me maybe' }), 'واتساب');
  await bad(put({ whatsapp: 'https://evil.example/x' }), 'واتساب');
  await bad(put({ whatsapp: '12' }), 'واتساب');
  await bad(put({ tiktok: 'http://www.tiktok.com/@x' }), 'TikTok');
  await bad(put({ tiktok: 'https://evil.example/www.tiktok.com/' }), 'TikTok');
  await bad(put({ instagram: 'javascript:alert(1)' }), 'Instagram');
  await bad(put({ facebook: 'https://www.facebook.com/x"><script>alert(1)</script>' }), 'Facebook');
  await bad(put({ facebook: 'https://www.facebook.com/a b' }), 'Facebook');
  assert.equal(JSON.stringify(srv.S.store.draft()), before, 'nothing was written');
  // accepted spellings
  ok(await put({ whatsapp: 'https://wa.me/213555123456' })); ok(await put({ whatsapp: '+33 7 53 49 01 00' })); ok(await put({ whatsapp: '' }));
});

test('apps: create -> hidden until published -> page, card, sitemap; rename keeps old links; hide; delete (with its buttons and legal pages)', async t => {
  const srv = await boot(t); const o = await owner(srv); const anon = srv.client();
  const before = (ok(await o.get('/api/admin/apps')).json.apps).length;
  const c = ok(await o.post('/api/admin/apps', APP)).json.app; assert.equal(c.id, 'demo-app'); assert.deepEqual(c.old_slugs, []);
  const list = ok(await o.get('/api/admin/apps')).json.apps; assert.equal(list.length, before + 1); const mine = list.find(a => a.id === 'demo-app'); assert.equal(mine._state, 'new'); assert.equal(mine._path, '/apps/demo-app/');
  assert.equal((await anon.get('/apps/demo-app/')).status, 404, 'a draft app is not public');
  assert.ok(ok(await o.get('/preview/apps/demo-app/')).text.includes('Demo App'), 'but the editor can preview it');
  await publish(o);
  const page = ok(await anon.get('/apps/demo-app/')); assert.ok(page.text.includes('Demo App') && page.text.includes('SoftwareApplication'));
  assert.ok(ok(await anon.get('/')).text.includes('href="/apps/demo-app/"'), 'card on the home page');
  assert.ok(ok(await anon.get('/sitemap.xml')).text.includes('https://whsto.com/apps/demo-app/'));
  const slash = await anon.get('/apps/demo-app'); assert.equal(slash.status, 301); assert.equal(slash.headers.get('location'), '/apps/demo-app/');
  // a button of this app + a legal page, to prove the cascade on delete
  const btn = ok(await o.post('/api/admin/buttons', { scope: 'app:demo-app', placement: 'hero', label: { ar: 'زر', en: 'Btn' }, url: 'https://example.com/demo' })).json.item;
  ok(await o.put('/api/admin/docs/demo-app:privacy', { title: { ar: 'خصوصية', en: 'Privacy' }, body: { ar: '<p>نص</p>', en: '<p>text</p>' } }));
  await publish(o); assert.equal((await anon.get('/apps/demo-app/privacy/')).status, 200); assert.ok(ok(await anon.get('/apps/demo-app/')).text.includes('href="https://example.com/demo"'));

  // rename: the old address still works (permanent redirect, also for the legal pages)
  ok(await o.put('/api/admin/apps/demo-app', { ...APP, slug: 'demo-app-2' }));
  const renamed = (ok(await o.get('/api/admin/apps')).json.apps).find(a => a.id === 'demo-app'); assert.equal(renamed.slug, 'demo-app-2'); assert.deepEqual(renamed.old_slugs, ['demo-app']);
  await publish(o);
  const mv = await anon.get('/apps/demo-app/'); assert.equal(mv.status, 301); assert.equal(mv.headers.get('location'), '/apps/demo-app-2/');
  assert.equal((await anon.get('/apps/demo-app/privacy/')).headers.get('location'), '/apps/demo-app-2/privacy/');
  assert.equal(ok(await anon.get('/apps/demo-app-2/')).status, 200);

  // hide: gone from page, home, sitemap; the editor can still preview it
  ok(await o.put('/api/admin/apps/demo-app', { ...APP, slug: 'demo-app-2', show: false })); await publish(o);
  assert.equal((await anon.get('/apps/demo-app-2/')).status, 404); assert.ok(!ok(await anon.get('/')).text.includes('/apps/demo-app-2/')); assert.ok(!ok(await anon.get('/sitemap.xml')).text.includes('demo-app-2'));
  assert.equal(ok(await o.get('/preview/apps/demo-app-2/')).status, 200);

  // delete: the app, its buttons and its legal pages go together
  ok(await o.del('/api/admin/apps/demo-app')); const d = srv.S.store.draft();
  assert.ok(!d.apps.some(a => a.id === 'demo-app') && !d.buttons.some(b => b.id === btn.id) && !Object.keys(d.docs).some(k => k.startsWith('demo-app:')));
  await publish(o); assert.equal((await anon.get('/apps/demo-app-2/privacy/')).status, 404);
  assert.equal((await o.del('/api/admin/apps/demo-app')).status, 404, 'deleting twice');
  assert.equal(ok(await o.get('/api/admin/apps')).json.apps.length, before);
});

test('apps: slug rules, reserved words, duplicates and unsafe links are rejected', async t => {
  const srv = await boot(t); const o = await owner(srv);
  for (const slug of ['admin', 'api', 'uploads', 'dl', 'tikboost', 'contact', 'Privacy', 'a', '-bad', 'bad_slug', 'has space', '../x', 'ا', '']) await bad(o.post('/api/admin/apps', { ...APP, slug }));
  await bad(o.post('/api/admin/apps', { ...APP, slug: 'socialnova' }), 'مستخدم');          // an existing app
  await bad(o.post('/api/admin/apps', { ...APP, name: '' }), 'اسم التطبيق');
  const evil = { icon: 'javascript:alert(1)', poster: 'http://example.com/a.png', card_image: '/uploads/../../etc/passwd', og_image: 'https://example.com/a.exe', video: 'https://example.com/v.png' };
  for (const [k, v] of Object.entries(evil)) await bad(o.post('/api/admin/apps', { ...APP, slug: 'x-' + k.replace('_', '-'), [k]: v }));
  await bad(o.post('/api/admin/apps', { ...APP, slug: 'x-shot', screenshots: ['https://example.com/ok.png', 'javascript:alert(1)'] }));
  await bad(o.post('/api/admin/apps', { ...APP, slug: 'x-apk', apk_url: 'http://example.com/a.apk' }), 'APK');
  await bad(o.post('/api/admin/apps', { ...APP, slug: 'x-apk2', apk_url: 'javascript:alert(1)' }), 'APK');
  await bad(o.post('/api/admin/apps', { ...APP, slug: 'x-play', play_url: 'http://play.google.com/store/apps/details?id=x' }), 'https');
  await bad(o.post('/api/admin/apps', { ...APP, slug: 'x-play2', play_url: 'javascript:alert(1)' }));
  assert.equal(srv.S.store.draft().apps.length, srv.S.store.published().apps.length, 'no rejected request created anything');
  const good = ok(await o.post('/api/admin/apps', { ...APP, slug: 'ok-app', icon: 'https://example.com/i.png', apk_url: 'https://example.com/a.apk', play_url: 'https://play.google.com/store/apps/details?id=x', card_class: 'nonsense' })).json.app;
  assert.equal(good.card_class, 'def', 'unknown card class falls back'); assert.equal(good.version, '1.0.0');
});

test('buttons, news and banners: validated, shown on the right page, and removable', async t => {
  const srv = await boot(t); const o = await owner(srv); const anon = srv.client();
  const BTN = { scope: 'home', placement: 'hero', label: { ar: 'زر الاختبار', en: 'Test button' }, url: 'https://example.com/x', mode: 'new', primary: true, icon: '⭐' };
  const b = ok(await o.post('/api/admin/buttons', BTN)).json.item; assert.match(b.id, /^b-/); assert.equal(b.mode, 'new');
  await publish(o);
  assert.ok(ok(await anon.get('/')).text.includes('href="https://example.com/x" target="_blank" rel="noopener"'), 'new-tab buttons carry rel=noopener');
  ok(await o.put('/api/admin/buttons/' + b.id, { ...BTN, enabled: false })); await publish(o);
  assert.ok(!ok(await anon.get('/')).text.includes('https://example.com/x'), 'a disabled button is not rendered');
  for (const url of ['javascript:alert(1)', 'data:text/html,x', '//evil.example/x', 'ftp://example.com', '', 'vbscript:x']) await bad(o.post('/api/admin/buttons', { ...BTN, url }), 'الزر');
  await bad(o.post('/api/admin/buttons', { ...BTN, scope: 'bogus' }), 'نطاق');
  await bad(o.post('/api/admin/buttons', { ...BTN, scope: 'home', placement: 'footer' }), 'موضع');
  await bad(o.post('/api/admin/buttons', { ...BTN, scope: 'app:ghost', placement: 'hero' }), 'التطبيق');
  await bad(o.post('/api/admin/buttons', { ...BTN, label: { ar: '', en: '' } }), 'نص الزر');
  ok(await o.post('/api/admin/buttons', { ...BTN, url: '{{contact.email_link}}', label: { ar: 'اكتب لنا', en: 'Write to us' } }));      // contact tokens are allowed as targets
  assert.equal((await o.put('/api/admin/buttons/b-nope', BTN)).status, 404);
  ok(await o.del('/api/admin/buttons/' + b.id)); assert.equal((await o.del('/api/admin/buttons/' + b.id)).status, 404);
  const ids = srv.S.store.draft().buttons.map(x => x.id); ok(await o.post('/api/admin/buttons/reorder', { ids: ids.slice().reverse() })); assert.deepEqual(srv.S.store.draft().buttons.filter(x => ids.includes(x.id)).sort((a, c) => a.order - c.order).map(x => x.id).slice(0, 2), ids.slice().reverse().slice(0, 2));

  // news
  const n = ok(await o.post('/api/admin/news', { title: { ar: 'خبر الاختبار', en: 'Test news' }, label: 'Dec 2026', date: '2026-12-01', items: [{ ar: 'بند أول', en: 'First item' }] })).json.item;
  await bad(o.post('/api/admin/news', { title: { ar: '', en: '' } }), 'عنوان'); await bad(o.post('/api/admin/news', { title: { ar: 'x', en: 'x' }, date: 'tomorrow' }), 'تاريخ');
  await publish(o); assert.ok(ok(await anon.get('/')).text.includes('خبر الاختبار'));
  ok(await o.put('/api/admin/news/' + n.id, { title: { ar: 'خبر الاختبار', en: 'Test news' }, published: false })); await publish(o);
  assert.ok(!ok(await anon.get('/')).text.includes('خبر الاختبار'), 'unpublished news is hidden');

  // banners: shown site-wide, honouring the date window
  const bn = ok(await o.post('/api/admin/banners', { text: { ar: 'شريط نشط', en: 'Live banner' }, style: 'warn', url: '/contact/' })).json.item; assert.equal(bn.style, 'warn');
  ok(await o.post('/api/admin/banners', { text: { ar: 'شريط مستقبلي', en: 'Future banner' }, from: '2999-01-01' }));
  ok(await o.post('/api/admin/banners', { text: { ar: 'شريط منتهٍ', en: 'Expired banner' }, to: '2000-01-01' }));
  assert.equal(ok(await o.post('/api/admin/banners', { text: { ar: 'x', en: 'x' }, style: 'weird' })).json.item.style, 'info');
  await bad(o.post('/api/admin/banners', { text: { ar: '', en: '' } }), 'نص الشريط'); await bad(o.post('/api/admin/banners', { text: { ar: 'x', en: 'x' }, from: '1/2/2026' }), 'من');
  await publish(o);
  for (const p of ['/', '/contact/', '/apps/socialnova/']) { const h = ok(await anon.get(p)).text; assert.ok(h.includes('شريط نشط') && h.includes('bnr-warn'), p); assert.ok(!h.includes('شريط مستقبلي') && !h.includes('شريط منتهٍ'), p + ': outside its dates'); }
});

test('legal pages are sanitised and understand contact tokens; app legal pages can be removed, core ones cannot', async t => {
  const srv = await boot(t); const o = await owner(srv); const anon = srv.client();
  const doc = { title: { ar: 'سياسة الخصوصية', en: 'Privacy Policy' }, updated: { ar: 'اليوم', en: 'Today' }, body: { ar: '<p>مرحبًا</p><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">x</a><iframe src="https://evil.example"></iframe>', en: '<p>Write to {{contact.email}}</p><a href="{{contact.email_link}}">mail</a>' } };
  ok(await o.put('/api/admin/docs/privacy', doc)); await publish(o);
  const h = ok(await anon.get('/privacy/')).text, en = ok(await anon.get('/en/privacy/')).text, fr = ok(await anon.get('/fr/privacy/')).text;
  assert.ok(h.includes('<p>مرحبًا</p>')); assert.ok(!/<script>alert|onerror|javascript:|<iframe/i.test(h), 'dangerous markup is removed');
  assert.ok(en.includes('Write to ' + srv.S.store.published().site.contact.email) && en.includes('href="mailto:'), 'tokens work inside policy text');
  assert.ok(fr.includes('Write to ') && fr.includes('class="fallback"'), 'a missing French body falls back to English, with a notice');
  await bad(o.put('/api/admin/docs/Bad Key', doc), 'مفتاح'); await bad(o.put('/api/admin/docs/ghost:privacy', doc), 'التطبيق'); await bad(o.put('/api/admin/docs/privacy', { ...doc, title: { ar: '', en: '' } }), 'عنوان');
  await bad(o.del('/api/admin/docs/privacy'), 'الأساسية');
  assert.equal(ok(await anon.get('/tikboz/terms/')).status, 200);
  ok(await o.del('/api/admin/docs/tikboz:terms')); await publish(o);
  assert.equal((await anon.get('/tikboz/terms/')).status, 404); assert.equal((await o.del('/api/admin/docs/tikboz:terms')).status, 404);
  assert.ok(!ok(await anon.get('/tikboz/')).text.includes('/tikboz/terms/'), 'the link to the removed page is gone');
});

test('page texts (slots): edit, publish, revert to the default; escaped; unknown keys refused', async t => {
  const srv = await boot(t); const o = await owner(srv); const anon = srv.client(); const reg = srv.S.renderer.registry;
  const key = 'home.hero.lead'; assert.ok(reg[key] && reg[key].kind === 'text', 'a hero text slot exists');
  const def = reg[key].def; const slots = ok(await o.get('/api/admin/slots?page=home')).json; assert.ok(slots.items.some(i => i.key === key));
  ok(await o.put('/api/admin/slots', { slots: { [key]: { ar: 'عنوان اختباري جديد', en: 'A brand new test headline', fr: 'Un tout nouveau titre' } } }));
  assert.ok(!ok(await anon.get('/')).text.includes('عنوان اختباري جديد'), 'draft only'); assert.ok(ok(await o.get('/preview/')).text.includes('عنوان اختباري جديد'));
  await publish(o);
  assert.ok(ok(await anon.get('/')).text.includes('عنوان اختباري جديد')); assert.ok(ok(await anon.get('/en/')).text.includes('A brand new test headline')); assert.ok(ok(await anon.get('/fr/')).text.includes('Un tout nouveau titre'));
  ok(await o.put('/api/admin/slots', { slots: { [key]: { ar: null, en: null, fr: null } } })); await publish(o);
  const back = ok(await anon.get('/')).text; assert.ok(!back.includes('عنوان اختباري جديد')); assert.ok(back.includes(def.ar), 'the default text is back');
  await bad(o.put('/api/admin/slots', { slots: { 'no.such.key': { ar: 'x' } } }), 'حقل غير معروف'); await bad(o.put('/api/admin/slots', {}), 'slots');
  ok(await o.put('/api/admin/slots', { slots: { [key]: { en: '<img src=x onerror=alert(1)>' } } })); await publish(o);
  const en = ok(await anon.get('/en/')).text; assert.ok(!en.includes('<img src=x') && en.includes('&lt;img src=x'), 'slot text is always escaped');
});

test('draft / publish / discard / versions: confirmation, snapshots, owner-only restore', async t => {
  const srv = await boot(t); const o = await owner(srv); const anon = srv.client(); const seed = srv.S.store.published().site.contact.email;
  assert.deepEqual(ok(await o.get('/api/admin/versions')).json.items, [], 'no snapshot before the first publish');
  assert.equal((await o.post('/api/admin/publish', { confirm: true })).status, 409, 'nothing to publish'); assert.equal((await o.post('/api/admin/discard', { confirm: true })).status, 409, 'nothing to discard');
  ok(await o.put('/api/admin/site', { contact: FULL })); assert.equal(ok(await o.get('/api/admin/changes')).json.dirty, true); assert.ok(ok(await o.get('/api/admin/changes')).json.items.some(c => c.p.includes('contact')));
  assert.equal((await o.post('/api/admin/discard', {})).status, 400, 'discard needs confirmation');
  ok(await o.post('/api/admin/discard', { confirm: true })); assert.equal(srv.S.store.draft().site.contact.email, seed, 'the draft is back to the published content'); assert.equal(srv.S.store.dirty(), false);
  ok(await o.put('/api/admin/site', { contact: FULL })); const p1 = (await publish(o)).json;
  ok(await o.put('/api/admin/site', { contact: { ...FULL, email: 'second@example.test' } })); const p2 = (await publish(o)).json; assert.notEqual(p1.snapshot, p2.snapshot);
  const vs = ok(await o.get('/api/admin/versions')).json.items; assert.equal(vs.length, 2); assert.ok(vs.every(v => v.by === OWNER.email && v.note === 'before-publish'));
  const first = vs[vs.length - 1];                                         // the oldest snapshot = the seed content before any edit
  assert.equal((await o.post('/api/admin/versions/' + first.id + '/restore', {})).status, 400, 'restore needs confirmation');
  assert.equal((await o.post('/api/admin/versions/zzzzzzzzzz/restore', { confirm: true })).status, 404); assert.equal((await o.post('/api/admin/versions/a/restore', { confirm: true })).status, 404);
  const rr = ok(await o.post('/api/admin/versions/' + first.id + '/restore', { confirm: true })).json; assert.ok(rr.snapshot);
  assert.equal(ok(await anon.get('/api/public/site-contact')).json.email, seed, 'restoring brings the old content back live'); assert.equal(srv.S.store.published()._meta.restoredFrom, first.id);
  assert.equal(ok(await o.get('/api/admin/versions')).json.items.length, 3, 'a restore snapshots the content it replaces, so it can be undone');
  const audit = ok(await o.get('/api/admin/audit')).json.items; for (const a of ['site.update', 'publish', 'discard', 'restore']) assert.ok(audit.some(e => e.action === a), a + ' is audited');
  const pubEntry = audit.find(e => e.action === 'publish'); assert.equal(pubEntry.email, OWNER.email); assert.equal(pubEntry.ip, '127.0.0.0', 'the audit log stores a truncated IP'); assert.ok(Array.isArray(pubEntry.changes) && pubEntry.changes.length > 0);
  const bk = ok(await o.get('/api/admin/backup')).json; assert.ok(bk.published && bk.draft && bk.exportedAt); assert.ok(!/scrypt|"salt"|"hash"/.test(JSON.stringify(bk)), 'the backup holds content only');
});

test('every stored content file is plain JSON on disk; a half-written publish cannot corrupt published.json', async t => {
  const srv = await boot(t); const o = await owner(srv);
  ok(await o.put('/api/admin/site', { contact: FULL })); await publish(o);
  const dir = path.join(srv.dataDir, 'content'); for (const f of ['draft.json', 'published.json']) JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith('.tmp')), [], 'no temp files left behind');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'published.json'), 'utf8')).site.contact.email, FULL.email);
  assert.ok(fs.readdirSync(path.join(dir, 'versions')).length >= 1);
  const search = ok(await o.get('/api/admin/search?q=tik')).json.items; assert.ok(search.some(i => i.type === 'app'));
  assert.deepEqual(ok(await o.get('/api/admin/search?q=t')).json.items, [], 'one-letter searches return nothing');
  const dash = ok(await o.get('/api/admin/dashboard')).json; assert.equal(dash.apps.published, srv.S.store.published().apps.length); assert.equal(dash.admins.total, 1);
});

'use strict';
// END-TO-END in a REAL browser (Chromium through Playwright) against the REAL server (node:http, temporary DATA_DIR).
// This is the user-facing half of the mandatory tests: "edit the e-mail / WhatsApp from the site panel" (18),
// "site edits persist after a reload" (19) and "tests on phone-size screens" (20).
//
//   1. desktop 1366x820, Arabic: wrong password -> sign in -> contact screen -> edit -> save as DRAFT (visitors still see the old
//      values) -> preview shows the draft -> «حفظ ونشر الآن» + confirmation -> a brand-new visitor sees it on every page ->
//      reload -> sign out / in -> restart the server on the same data -> still there (also the session cookie)
//   2. phone 390x844 (touch, burger menu): same flow, and no horizontal scrolling anywhere, in the panel or on the public site
//   3. invalid values are refused by the UI / the server and nothing is published
//   4. the panel in AR / FR / EN: no console errors, no untranslated Arabic in the French and English screens
//   5. a visitor's stored-XSS message is shown as TEXT in the panel
//   6. an analyst's panel hides (and the router refuses) what the role may not do
//
// Needs Playwright + Chromium. When they are not installed the tests are reported as SKIPPED — never as passed.
//   NODE_PATH=$(npm root -g) npm test            # when playwright is installed globally
//   E2E_SHOTS=/some/dir npm test                 # optional: also save screenshots for a human to look at
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { OWNER, start, owner } = require('./helpers');

function loadPlaywright() {
  const tries = ['playwright'];
  try { tries.push(path.join(require('child_process').execFileSync('npm', ['root', '-g'], { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }).trim(), 'playwright')); } catch (e) { /* npm not available */ }
  for (const id of tries) { try { return require(id); } catch (e) { /* next */ } }
  return null;
}
const pw = loadPlaywright();
let browser = null, why = pw ? '' : 'playwright is not installed';
const SHOTS = process.env.E2E_SHOTS || '';
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const FULL = { email: 'support@example.test', whatsapp: '+213 555 12 34 56' };      // reserved test domain / a made-up number: this is a throw-away data dir, never a real site
const WA_LINK = 'https://wa.me/213555123456';
const DESK = { width: 1366, height: 820 }, PHONE = { width: 390, height: 844 };
const EMAIL_IN = '#main input[type=email]', WA_IN = '#main input[placeholder="+33753490100"]';

// everything the browser reports as wrong lands in `errs`
function watch(page, errs, label) {
  // Screenshots of the 3D character make the software graphics driver mention its own speed. That is not the page's doing.
  const driver = /GL Driver Message .*ReadPixels/;
  page.on('console', m => { if (driver.test(m.text())) return; if (m.type() === 'error' || m.type() === 'warning') errs.push(label + ' console.' + m.type() + ': ' + m.text()); });
  page.on('pageerror', e => errs.push(label + ' pageerror: ' + e.message));
  page.on('requestfailed', r => errs.push(label + ' requestfailed: ' + r.url() + ' ' + ((r.failure() || {}).errorText || '')));
  page.on('response', r => { if (r.status() >= 400 && !/favicon/.test(r.url())) errs.push(label + ' http ' + r.status() + ' ' + r.url()); });
}
const adminCtx = (o = {}) => { const { lang = 'ar', phone = false, storageState } = o; return browser.newContext(Object.assign({ viewport: phone ? PHONE : DESK, locale: lang, deviceScaleFactor: phone ? 2 : 1 }, phone ? { isMobile: true, hasTouch: true } : {}, storageState ? { storageState } : {})).then(async c => { await c.addInitScript(l => { try { localStorage.setItem('wadm_lang', l); } catch (e) { /* storage blocked */ } }, lang); return c; }); };
const visitorCtx = (phone = false) => browser.newContext(Object.assign({ viewport: phone ? PHONE : DESK, locale: 'ar', deviceScaleFactor: phone ? 2 : 1 }, phone ? { isMobile: true, hasTouch: true } : {}));

async function signIn(page, B, who = OWNER) {
  await page.goto(B + '/admin/', { waitUntil: 'networkidle' });
  await page.fill('input[name=email]', who.email); await page.fill('input[name=password]', who.password);
  await page.click('button[type=submit]'); await page.waitForSelector('.shell .kpis, .shell #main', { timeout: 10000 });
}
// Mobile emulation GROWS the layout viewport when the page is wider than the screen (innerWidth follows the content), so the
// width of the device itself is what the content must fit into.
const overflow = (page, width) => page.evaluate(w => document.documentElement.scrollWidth - (w || window.innerWidth), width || 0);
const clearToasts = page => page.evaluate(() => { const t = document.getElementById('toasts'); if (t) t.innerHTML = ''; });
// a public page as a visitor sees it: every link, the text, and whether it scrolls sideways
async function visit(ctx, B, p, width) {
  const page = await ctx.newPage(); const errs = []; watch(page, errs, 'public ' + p);
  const resp = await page.goto(B + p, { waitUntil: 'networkidle' });
  const r = { status: resp.status(), errs, hrefs: await page.$$eval('a[href]', a => a.map(x => x.getAttribute('href'))), text: await page.evaluate(() => document.body.innerText), over: await overflow(page, width), visibleMail: await page.locator('a[href^="mailto:"]:visible').count(), visibleWa: await page.locator('a[href^="https://wa.me/"]:visible').count() };
  await page.close(); return r;
}
const PUBLIC_PAGES = ['/', '/contact/', '/privacy/', '/tikboz/privacy/'];
async function assertSite(ctx, B, want, gone, label) {
  for (const p of PUBLIC_PAGES) {
    const r = await visit(ctx, B, p);
    assert.equal(r.status, 200, label + ' ' + p); assert.deepEqual(r.errs, [], label + ' ' + p + ': the public page must load without errors');
    assert.ok(r.hrefs.includes('mailto:' + want.email), label + ' ' + p + ' links the e-mail ' + want.email);
    if (p === '/' || p === '/contact/') assert.ok(r.hrefs.includes(want.wa), label + ' ' + p + ' links WhatsApp ' + want.wa);
    if (p === '/contact/') assert.ok(r.text.includes(want.email), label + ' /contact/ shows the e-mail as text');
    for (const g of gone) { assert.ok(!r.hrefs.some(h => h.includes(g)), label + ' ' + p + ' must not link ' + g); assert.ok(!r.text.includes(g), label + ' ' + p + ' must not show ' + g); }
  }
}

describe('admin panel in a real browser', { concurrency: false }, () => {
  before(async () => { if (!pw) return; try { browser = await pw.chromium.launch(); } catch (e) { why = 'chromium cannot start: ' + String(e.message).split('\n')[0]; } });
  after(async () => { if (browser) await browser.close(); });

  it('desktop: sign in, edit e-mail + WhatsApp, draft vs published, preview, publish, public site, reload, restart (mandatory 18 / 19)', async t => {
    if (!browser) return t.skip(why);
    let live = await start(); const dir = live.dataDir; const first = live;
    t.after(async () => { try { await live.close(); } catch (e) { /* already closed */ } first.cleanup(); });
    const old = { email: live.S.store.published().site.contact.email, wa: 'https://wa.me/' + live.S.store.published().site.contact.whatsapp.replace(/\D/g, '') };
    assert.ok(old.email && old.wa.length > 15, 'the seed carries the real contact details');
    const NEW = { email: FULL.email, wa: WA_LINK };
    const errs = []; const admin = await adminCtx(); const page = await admin.newPage(); watch(page, errs, 'admin');
    const visitor = await visitorCtx();

    // 0) wrong password: an Arabic error, still on the sign-in screen (the browser logs the 401 itself)
    await page.goto(live.B + '/admin/', { waitUntil: 'networkidle' });
    await shot(page, 'desk-login');
    await page.fill('input[name=email]', OWNER.email); await page.fill('input[name=password]', 'definitely-the-wrong-password');
    await page.click('button[type=submit]'); await page.waitForSelector('.login-err:not(.hidden)');
    assert.ok((await page.textContent('.login-err')).trim().length > 3); assert.equal(await page.locator('.shell').count(), 0, 'not signed in');
    assert.ok(errs.length > 0 && errs.every(e => /401/.test(e)), 'only the expected 401: ' + JSON.stringify(errs)); errs.length = 0;

    // 1) the real sign-in
    await page.fill('input[name=password]', OWNER.password); await page.click('button[type=submit]'); await page.waitForSelector('.shell .kpis', { timeout: 10000 });
    assert.match(await page.title(), /WHSTO/); assert.equal(await overflow(page) <= 0, true);
    await shot(page, 'desk-dashboard');

    // 2) the contact screen starts from what is published
    await page.evaluate(() => { location.hash = '#/contact'; }); await page.waitForSelector(EMAIL_IN);
    assert.ok((await page.$$eval('#main dl.kv dd', d => d.map(x => x.textContent))).includes(old.email), 'the card "published now" shows the real value');
    assert.equal(await page.inputValue(EMAIL_IN), old.email);

    // 3) typing updates the test links immediately
    await page.fill(EMAIL_IN, FULL.email); await page.fill(WA_IN, FULL.whatsapp);
    assert.equal(await page.locator('#main a[href="mailto:' + FULL.email + '"]').count(), 1);
    assert.equal(await page.locator('#main a[href="' + WA_LINK + '"]').count(), 1);

    // 4) «حفظ في المسودة»: only the draft changes — visitors still see the old values
    await page.locator('#main .savebar button').nth(0).click(); await page.waitForSelector('#toasts .toast.ok'); assert.equal(await page.locator('#toasts .toast.err').count(), 0);
    await page.waitForSelector('.pubchip:not(.clean)', { timeout: 8000 });
    const before = await visit(visitor, live.B, '/'); assert.ok(before.hrefs.includes('mailto:' + old.email) && !before.hrefs.includes('mailto:' + FULL.email), 'visitors still see the OLD e-mail');
    assert.equal((await (await visitor.request.get(live.B + '/api/public/site-contact')).json()).email, old.email, 'the app endpoint still serves the published value');

    // 5) the preview (signed-in only) shows the draft
    const pv = await admin.newPage(); watch(pv, errs, 'preview'); await pv.goto(live.B + '/preview/contact/', { waitUntil: 'networkidle' });
    assert.ok((await pv.$$eval('a[href]', a => a.map(x => x.getAttribute('href')))).includes('mailto:' + FULL.email), 'the preview shows the draft'); await pv.close();
    assert.equal((await visitor.request.get(live.B + '/preview/contact/', { maxRedirects: 0 })).status(), 302, 'a visitor cannot open the preview');

    // 6) «🚀 حفظ ونشر الآن»: a confirmation first, then it is live
    await clearToasts(page); await page.locator('#main .savebar button').nth(1).click(); await page.waitForSelector('.modal-back .modal');
    assert.ok((await page.textContent('.modal .confirm-msg')).trim().length > 10); await shot(page, 'desk-publish-confirm');
    assert.equal(await page.locator('.pubchip.clean').count(), 0, 'nothing is published before the confirmation');
    assert.equal((await (await visitor.request.get(live.B + '/api/public/site-contact')).json()).email, old.email);
    await page.click('.modal-f button.pri'); await page.waitForSelector('#toasts .toast.ok'); await page.waitForSelector('.pubchip.clean', { timeout: 8000 });
    await page.waitForFunction(e => [...document.querySelectorAll('#main dl.kv dd')].some(d => d.textContent === e), FULL.email);
    await shot(page, 'desk-contact-published');

    // 7) a brand-new visitor: every page changed at once, nothing of the old value is left
    await assertSite(visitor, live.B, NEW, [old.email, old.wa], 'after publish');
    const api = await (await visitor.request.get(live.B + '/api/public/site-contact')).json(); assert.equal(api.email, FULL.email); assert.ok(String(api.whatsapp).replace(/\D/g, '') === '213555123456');

    // 8) reload: still signed in, the values come back from the server
    await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector(EMAIL_IN);
    assert.equal(await page.inputValue(EMAIL_IN), FULL.email); assert.equal(await page.inputValue(WA_IN), FULL.whatsapp);
    assert.equal(await page.locator('.pubchip.clean').count(), 1, 'draft == published');

    // 9) sign out through the menu: the session is really gone, then sign in again
    await page.click('.userbtn'); await page.click('.usermenu .pop a.pop-i >> nth=-1'); await page.waitForSelector('input[name=email]');
    assert.equal((await admin.request.get(live.B + '/api/admin/me')).status(), 401, 'the session was revoked on the server');
    await signIn(page, live.B); await page.evaluate(() => { location.hash = '#/contact'; }); await page.waitForSelector(EMAIL_IN);
    assert.deepEqual(errs.filter(e => !/\b401\b/.test(e)), [], 'no console / page errors in the admin'); errs.length = 0;

    // 10) restart the server on the SAME data directory: values and the session survive
    const state = await admin.storageState(); await admin.close();                               // closing first: the page would poll a dead server
    await live.close(); live = await start({ dataDir: dir });
    await assertSite(visitor, live.B, NEW, [old.email, old.wa], 'after restart');
    const admin2 = await adminCtx({ storageState: state }); const page2 = await admin2.newPage(); watch(page2, errs, 'admin after restart');
    await page2.goto(live.B + '/admin/#/contact', { waitUntil: 'networkidle' }); await page2.waitForSelector(EMAIL_IN, { timeout: 10000 });
    assert.equal(await page2.inputValue(EMAIL_IN), FULL.email); assert.equal(await page2.inputValue(WA_IN), FULL.whatsapp);
    assert.deepEqual(errs, [], 'no errors after the restart'); await admin2.close(); await visitor.close();
  });

  it('phone 390x844 (touch, burger menu): the same flow, no sideways scrolling in the panel or on the public site (mandatory 20)', async t => {
    if (!browser) return t.skip(why);
    const srv = await start(); t.after(async () => { await srv.close(); srv.cleanup(); });
    const old = { email: srv.S.store.published().site.contact.email, wa: 'https://wa.me/' + srv.S.store.published().site.contact.whatsapp.replace(/\D/g, '') };
    const errs = []; const admin = await adminCtx({ phone: true }); const page = await admin.newPage(); watch(page, errs, 'phone admin');
    const visitor = await visitorCtx(true);

    await signIn(page, srv.B); await page.waitForSelector('.kpis'); assert.ok(await overflow(page, PHONE.width) <= 0, 'dashboard does not scroll sideways'); await shot(page, 'phone-dashboard');
    assert.equal(await page.locator('.side.open').count(), 0, 'the menu starts closed');
    await page.locator('.burger').tap(); await page.waitForSelector('.side.open'); await shot(page, 'phone-menu');
    await page.locator('.side a[data-path="/contact"]').tap(); await page.waitForSelector(EMAIL_IN);
    assert.equal(await page.locator('.side.open').count(), 0, 'the menu closes after choosing a page');
    assert.ok(await overflow(page, PHONE.width) <= 0, 'contact screen does not scroll sideways');

    await page.fill(EMAIL_IN, FULL.email); await page.fill(WA_IN, FULL.whatsapp); await shot(page, 'phone-contact-edit');
    await page.locator('#main .savebar button').nth(0).tap(); await page.waitForSelector('#toasts .toast.ok');
    assert.equal(srv.S.store.published().site.contact.email, old.email, 'the draft step did not publish');
    await clearToasts(page); await page.locator('#main .savebar button').nth(1).tap(); await page.waitForSelector('.modal-back .modal');
    assert.ok(await overflow(page, PHONE.width) <= 0, 'the confirmation dialog fits the phone'); await shot(page, 'phone-publish-confirm');
    const box = await page.locator('.modal').boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= PHONE.width + 1, 'the dialog is inside the screen');
    await page.locator('.modal-f button.pri').tap(); await page.waitForSelector('#toasts .toast.ok'); await page.waitForSelector('.pubchip.clean', { timeout: 8000 });
    assert.equal(srv.S.store.published().site.contact.email, FULL.email, 'published');
    assert.deepEqual(errs, [], 'no console / page errors on the phone panel');

    for (const p of PUBLIC_PAGES) {
      const r = await visit(visitor, srv.B, p, PHONE.width);
      assert.equal(r.status, 200, p); assert.deepEqual(r.errs, [], p); assert.ok(r.over <= 0, p + ' scrolls sideways on a phone (' + r.over + 'px)');
      assert.ok(r.hrefs.includes('mailto:' + FULL.email), p + ' e-mail'); assert.ok(!r.text.includes(old.email), p + ' old e-mail gone');
    }
    const c = await visit(visitor, srv.B, '/contact/', PHONE.width); assert.ok(c.visibleMail >= 1 && c.visibleWa >= 1, 'the contact page shows the e-mail and WhatsApp buttons on a phone');
    const pg = await visitor.newPage(); await pg.goto(srv.B + '/contact/', { waitUntil: 'networkidle' }); await shot(pg, 'phone-public-contact'); await pg.close();
    await admin.close(); await visitor.close();
  });

  it('invalid contact values are refused by the screen / the server and nothing is published', async t => {
    if (!browser) return t.skip(why);
    const srv = await start(); t.after(async () => { await srv.close(); srv.cleanup(); });
    const old = srv.S.store.published().site.contact; const draftBefore = JSON.stringify(srv.S.store.draft().site.contact);
    const errs = []; const admin = await adminCtx(); const page = await admin.newPage(); watch(page, errs, 'admin');
    await signIn(page, srv.B); await page.evaluate(() => { location.hash = '#/contact'; }); await page.waitForSelector(EMAIL_IN);

    // (a) a bad e-mail is caught by the screen before anything is sent
    await page.fill(EMAIL_IN, 'not an e-mail <b>'); await page.locator('#main .savebar button').nth(1).click();
    await page.waitForSelector('#toasts .toast.err'); assert.equal(await page.locator('.modal-back').count(), 0, 'no confirmation for an invalid value');
    assert.equal(JSON.stringify(srv.S.store.draft().site.contact), draftBefore, 'the draft is untouched'); assert.deepEqual(errs, [], 'a client-side refusal makes no failing request');
    // (b) a social link with the right host but plain http is refused by the SERVER (the browser logs the 400 itself); the whole save is rejected
    await clearToasts(page); await page.fill(EMAIL_IN, old.email); await page.fill('#main input[placeholder^="https://www.instagram.com"]', 'http://www.instagram.com/example.test/');
    await page.locator('#main .savebar button').nth(0).click(); await page.waitForSelector('#toasts .toast.err');
    assert.ok(errs.some(e => /http 400/.test(e)) && errs.every(e => /400/.test(e)), JSON.stringify(errs));
    assert.equal(JSON.stringify(srv.S.store.draft().site.contact), draftBefore, 'the rejected save left the draft untouched');
    assert.equal(srv.S.store.published().site.contact.email, old.email); await shot(page, 'desk-contact-refused');
    // (c) the same screen with an EMPTY WhatsApp hides the channel from the site after publishing — an explicit, valid choice
    errs.length = 0; await clearToasts(page); await page.fill('#main input[placeholder^="https://www.instagram.com"]', old.instagram || '');
    await page.fill(WA_IN, ''); await page.locator('#main .savebar button').nth(1).click(); await page.waitForSelector('.modal-back .modal'); await page.click('.modal-f button.pri');
    await page.waitForSelector('#toasts .toast.ok'); assert.equal(srv.S.store.published().site.contact.whatsapp, '');
    const v = await visitorCtx(); const home = await visit(v, srv.B, '/'); assert.ok(!home.hrefs.some(h => h.startsWith('https://wa.me/')), 'no WhatsApp link is left on the home page');
    assert.ok(home.hrefs.includes('mailto:' + old.email), 'the e-mail is untouched'); assert.deepEqual(errs, []);
    await v.close(); await admin.close();
  });

  it('AR / FR / EN: every main screen loads without console errors; no Arabic is left in the French and English screens', async t => {
    if (!browser) return t.skip(why);
    const srv = await start(); t.after(async () => { await srv.close(); srv.cleanup(); });
    const ROUTES = ['/', '/apps', '/content', '/buttons', '/contact', '/news', '/media', '/publish', '/stats', '/messages', '/users', '/security', '/audit', '/account'];
    // Arabic that is CONTENT (button labels, app names, news… written by the owner in both languages and shown as such in lists) is fine;
    // Arabic that is not part of the stored content is interface text nobody translated.
    const known = [...new Set((JSON.stringify(srv.S.store.draft()) + JSON.stringify(srv.S.store.published())).match(/[؀-ۿ]+/g) || [])];
    const arabicLeft = page => page.evaluate(known => {
      const out = [], ok = new Set(known);
      for (const sel of ['.side', '.top', '#main']) {
        const el = document.querySelector(sel); if (!el) continue;
        const c = el.cloneNode(true); c.querySelectorAll('select,script,style').forEach(n => n.remove());      // the language list itself is written in each language
        for (const m of (c.textContent.match(/[؀-ۿ]+/g) || [])) if (!ok.has(m)) out.push(sel + ': ' + m);
      }
      return out.slice(0, 6);
    }, known);
    for (const lang of ['ar', 'fr', 'en']) for (const phone of [false, true]) {
      const errs = []; const ctx = await adminCtx({ lang, phone }); const page = await ctx.newPage(); watch(page, errs, lang + (phone ? '/phone' : '/desk'));
      await signIn(page, srv.B);
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang === 'ar' ? 'ar' : lang, 'the <html lang> follows the language'); assert.equal(await page.evaluate(() => document.documentElement.dir), lang === 'ar' ? 'rtl' : 'ltr');
      for (const r of ROUTES) {
        await page.evaluate(h => { location.hash = h; }, '#' + r);
        await page.waitForFunction(h => location.hash === h && !document.querySelector('#main .loading') && document.querySelector('#main').children.length > 0, '#' + r, { timeout: 10000 });
        await page.waitForTimeout(120);
        assert.ok(await overflow(page, phone ? PHONE.width : 0) <= 0, lang + ' ' + r + ' scrolls sideways' + (phone ? ' on a phone' : ''));
        if (lang !== 'ar') assert.deepEqual(await arabicLeft(page), [], lang + ' ' + r + ': untranslated Arabic left in the screen');
        if (!phone && r === '/contact') await shot(page, lang + '-desk-contact');
      }
      assert.deepEqual(errs, [], lang + ': console / page errors'); await ctx.close();
    }
  });

  it('a visitor message with HTML / script is shown as plain text in the panel (stored XSS)', async t => {
    if (!browser) return t.skip(why);
    const srv = await start({ env: { TRUST_PROXY_HOPS: '1' } }); t.after(async () => { await srv.close(); srv.cleanup(); });
    const PAYLOAD = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script><svg onload="window.__xss=3">';
    const r = await srv.client().post('/api/contact', { name: '<b onmouseover="window.__xss=4">Amine</b>', email: 'amine@example.test', message: PAYLOAD + ' hello from a visitor' }, { headers: { 'X-Forwarded-For': '198.51.100.77' } });
    assert.equal(r.status, 200, r.text);
    const errs = []; const admin = await adminCtx(); const page = await admin.newPage(); watch(page, errs, 'admin');
    await signIn(page, srv.B); await page.evaluate(() => { location.hash = '#/messages'; }); await page.waitForFunction(() => document.querySelector('#main') && /hello from a visitor/.test(document.querySelector('#main').textContent), null, { timeout: 10000 });
    const main = await page.evaluate(() => ({ text: document.querySelector('#main').textContent, imgs: document.querySelectorAll('#main img[src="x"], #main svg[onload], #main [onerror], #main [onmouseover], #main script').length, flag: window.__xss }));
    assert.ok(main.text.includes('<img src=x onerror="window.__xss=1">'), 'the markup is displayed literally'); assert.equal(main.imgs, 0, 'no element was created from the message'); assert.equal(main.flag, undefined, 'no script ran');
    await shot(page, 'desk-messages');
    assert.deepEqual(errs.filter(e => !/Content Security Policy/i.test(e)), [], 'no other errors'); await admin.close();
  });

  it('an analyst sees only what the role allows, and the router refuses the rest (UI side of the roles matrix)', async t => {
    if (!browser) return t.skip(why);
    const srv = await start(); t.after(async () => { await srv.close(); srv.cleanup(); });
    const o = await owner(srv); const AN = { email: 'analyst@example.test', password: 'Tr0ub4dor&3-long-analyst' };
    assert.equal((await o.post('/api/admin/users', { email: AN.email, name: 'Analyst', role: 'analyst', password: AN.password })).status, 200);
    const errs = []; const ctx = await adminCtx(); const page = await ctx.newPage(); watch(page, errs, 'analyst');
    await signIn(page, srv.B, AN);
    const nav = await page.$$eval('.side a[data-path]', a => a.map(x => x.dataset.path));
    for (const p of ['/', '/stats', '/security', '/account']) assert.ok(nav.includes(p), 'analyst menu has ' + p);
    for (const p of ['/messages', '/audit', '/users']) assert.ok(!nav.includes(p), 'analyst menu must not have ' + p);
    // content is read-only: the screen renders, but without any save button
    await page.evaluate(() => { location.hash = '#/contact'; }); await page.waitForSelector('#main input[type=email]');
    assert.equal(await page.locator('#main .savebar').count(), 0, 'no save / publish bar for a read-only role');
    // the statistics export is allowed for an analyst
    await page.evaluate(() => { location.hash = '#/stats'; }); await page.waitForSelector('#main .kpis');
    assert.equal(await page.locator('#main a[href^="/api/admin/stats/export.csv"]').count(), 1, 'CSV export link');
    for (const h of ['#/users', '#/messages', '#/audit']) {
      await page.evaluate(x => { location.hash = x; }, h); await page.waitForFunction(() => /403/.test(document.querySelector('#main').textContent), null, { timeout: 8000 });
    }
    // the server says the same, whatever the screen shows
    assert.equal((await ctx.request.get(srv.B + '/api/admin/messages')).status(), 403);
    const me = await (await ctx.request.get(srv.B + '/api/admin/me')).json(); assert.equal(me.user.role, 'analyst');
    const w = await ctx.request.put(srv.B + '/api/admin/site', { data: { contact: { email: 'x@example.test' } }, headers: { 'X-CSRF-Token': me.csrf, Origin: srv.B } });
    assert.equal(w.status(), 403); assert.notEqual((await w.json()).code, 'csrf', 'refused for the role, not for a missing token');
    assert.deepEqual(errs.filter(e => !/\b403\b/.test(e)), [], 'no console errors other than the expected 403s'); await ctx.close();
  });
});

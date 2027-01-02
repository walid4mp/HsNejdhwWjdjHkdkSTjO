'use strict';
// Elegancia Dental (/Elegancia-Dental/): the committed pages match their source, have no dead links, and hours / booking / languages work in a real browser.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'Elegancia-Dental'), { buildDental, buildRedirects } = require('../scripts/build-dental');
const walk = (d, b = d, o = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p, b, o) : o.push(path.relative(b, p)); } return o.sort(); };
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png' };
async function serve(t, dir = OUT) { const s = http.createServer((q, r) => { let f = path.join(dir, decodeURIComponent(q.url.split('?')[0]).replace(/^\/Elegancia-Dental/, '')); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(e ? 'no' : b); }); }); await new Promise(k => s.listen(0, '127.0.0.1', k)); t.after(() => s.close()); return 'http://127.0.0.1:' + s.address().port + '/Elegancia-Dental/'; }
async function browser(t) { let chromium; try { ({ chromium } = require('playwright')); } catch { t.skip('playwright is not installed'); return; } let b; try { b = await chromium.launch(); } catch { t.skip('no browser'); return; } t.after(() => b.close()); return b; }
const L = ['', 'ar/', 'en/'], P = ['', 'rendez-vous/', 'confidentialite/'], tmp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dental-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('dental: committed pages equal a fresh build', t => {
  const out = tmp(t); buildDental({ out }); assert.deepEqual(walk(OUT), walk(out));
  for (const f of walk(out)) assert.ok(fs.readFileSync(path.join(out, f)).equals(fs.readFileSync(path.join(OUT, f))), f + ' drifted: run node scripts/build-dental.js');
});
test('dental: every old /dental/ page forwards to the same page at the new address', async t => {
  const out = tmp(t), old = path.join(ROOT, 'dental'); buildRedirects({ out }); assert.deepEqual(walk(old), walk(out)); for (const f of walk(out)) assert.equal(fs.readFileSync(path.join(old, f), 'utf8'), fs.readFileSync(path.join(out, f), 'utf8'));
  assert.deepEqual(walk(old).filter(f => f.endsWith('.html')), walk(OUT).filter(f => f.endsWith('.html')));
  const b = await browser(t); if (!b) return; const p = await b.newPage(); await p.route('https://whsto.com/**', r => { const u = new URL(r.request().url()); let f = path.join(ROOT, u.pathname); if (f.endsWith('/')) f += 'index.html'; r.fulfill({ path: f, contentType: TYPES[path.extname(f)] }); });
  for (const f of ['', 'ar/', 'en/confidentialite/', 'ar/rendez-vous/?besoin=implants']) { await p.goto('https://whsto.com/dental/' + f).catch(() => {}); await p.waitForURL('https://whsto.com/Elegancia-Dental/' + f); }
});
test('dental: no dead links, one phone number, right hours, complete metadata, stays inside its folder', () => {
  const pages = walk(OUT).filter(f => f.endsWith('.html')); assert.equal(pages.length, 9);
  for (const f of pages) { const h = fs.readFileSync(path.join(OUT, f), 'utf8'), body = h.replace(/<script[\s\S]*?<\/script>/g, '');
    assert.ok(!/undefined|NaN|\[object/.test(body), f); assert.ok(!/ style="| on\w+="/.test(h), f + ': inline code would be blocked by the CSP');
    for (const m of h.matchAll(/wa\.me\/(\d+)/g)) assert.equal(m[1], '213776111812'); for (const m of h.matchAll(/href="tel:([^"]+)"/g)) assert.equal(m[1], '+213776111812');
    for (const m of h.matchAll(/\s(?:href|src)="([^"]*)"/g)) { const u = m[1]; if (/^(https:\/\/(whsto\.com\/Elegancia-Dental\/|wa\.me\/|maps\.app\.goo\.gl\/LHnPP47eCbHkF16p6)|tel:)/.test(u)) continue;
      if (u.startsWith('#')) { assert.ok(h.includes(`id="${u.slice(1)}"`), f + ' -> ' + u); continue; }
      assert.ok(u.startsWith('/Elegancia-Dental/'), f + ' leaves the folder: ' + u); const [p, a] = u.split('#'), q = p.split('?')[0].slice(18), file = path.join(OUT, q === '' || q.endsWith('/') ? q + 'index.html' : q); assert.ok(fs.existsSync(file), f + ' -> ' + u); if (a) assert.ok(fs.readFileSync(file, 'utf8').includes(`id="${a}"`), f + ' -> ' + u); }
    for (const x of ['rel="canonical"', 'hreflang="x-default"', 'og:image', 'name="description"']) assert.ok(h.includes(x), f + ' ' + x); }
  for (const l of L) { const h = fs.readFileSync(path.join(OUT, l, 'index.html'), 'utf8'), d = JSON.parse(h.match(/ld\+json">(.*?)<\/script>/)[1]); assert.equal(d['@type'], 'Dentist'); assert.equal(d.aggregateRating, undefined);
    assert.deepEqual(d.openingHoursSpecification.map(x => [x.dayOfWeek.split('/').pop(), x.opens, x.closes]), [['Saturday', '09:00', '18:00'], ['Sunday', '13:30', '18:00'], ['Monday', '09:00', '17:00'], ['Tuesday', '09:30', '19:00'], ['Wednesday', '09:00', '17:00'], ['Thursday', '09:00', '18:30']]); }
  assert.equal((fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8').match(/<loc>/g) || []).length, 9);
});
test('dental: browser: every page at five sizes, no sideways scroll, no error, no outside request', async t => {
  const b = await browser(t); if (!b) return; const B = await serve(t), errs = [];
  await Promise.all([[320, 640], [390, 844], [820, 1180], [1440, 900], [2560, 1300]].map(async ([w, h]) => { const p = await b.newPage({ viewport: { width: w, height: h } });
    p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('response', r => r.status() >= 400 && errs.push(r.status() + r.url())); p.on('request', r => /^http:\/\/127|^data:/.test(r.url()) || errs.push('outside: ' + r.url()));
    for (const l of L) for (const u of P) { await p.goto(B + l + u); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('h1,h2,.btn,.dock a,.top>*')].every(e => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= -1 && r.right <= innerWidth + 1 && e.scrollWidth <= e.clientWidth + 1); })), `overflow ${w} ${l}${u}`); assert.equal(await p.getAttribute('html', 'dir'), l === 'ar/' ? 'rtl' : 'ltr'); } }));
  assert.deepEqual(errs, []);
});
test('dental: browser: open / closed follows Algiers time, whatever the visitor\'s zone', async t => {
  const b = await browser(t); if (!b) return; const B = await serve(t);
  for (const [utc, zone, open, re, day] of [['2027-01-04T15:15:00Z', 'Asia/Tokyo', true, /ferme dans 45 min/, 1], ['2027-01-04T16:00:00Z', 'America/New_York', false, /ouvre mardi à 09:30/, 1], ['2027-01-03T10:00:00Z', 'UTC', false, /pour l’instant, ouvre à 13:30/, 0], ['2027-01-01T10:00:00Z', 'UTC', false, /ouvre samedi à 09:00/, 5], ['2027-01-07T08:00:00Z', 'UTC', true, /ferme dans 9 h 30 min/, 4], ['2027-01-07T23:30:00Z', 'UTC', false, /ouvre samedi à 09:00/, 5]]) {
    const c = await b.newContext({ timezoneId: zone }), p = await c.newPage(); await p.clock.setFixedTime(new Date(utc)); await p.goto(B); const s = p.locator('.hours [data-status]'); assert.match(await s.textContent(), re, utc); assert.equal(/open/.test(await s.getAttribute('class')), open, utc); assert.equal(await p.getAttribute('tr.now', 'data-day'), String(day), utc); await c.close(); }
});
test('dental: browser: booking: need carried over, checks, French and Arabic messages, never "confirmed"', async t => {
  const b = await browser(t); if (!b) return; const B = await serve(t), c = await b.newContext({ viewport: { width: 390, height: 844 } }); await c.route(/wa\.me|whatsapp/, r => r.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }));
  const p = await c.newPage(); await p.clock.setFixedTime(new Date('2027-01-04T14:00:00Z')); await p.goto(B); assert.equal(await p.locator('.needs li').count(), 9); await p.click('a[href$="besoin=implants"]'); await p.waitForURL(/rendez-vous/); assert.ok(await p.isChecked('[value=implants]')); await p.check('[value=controle]');
  assert.equal(await p.locator('.days input').count(), 12); assert.ok(!(await p.locator('.days input').evaluateAll(a => a.some(i => new Date(i.value).getUTCDay() === 5))), 'no Friday');
  await p.click('[type=submit]'); assert.ok(!(await p.isVisible('.sent'))); assert.match(await p.textContent('[data-f=day] .err'), /jour/);
  await p.check('.days input >> nth=0'); assert.deepEqual(await p.locator('[name=time] option').evaluateAll(o => o.map(x => x.value)), ['', '16:00', '16:30'], 'today: only times still ahead');
  await p.check('.days [value="2027-01-05"]'); await p.selectOption('[name=time]', '09:30'); await p.fill('[name=name]', 'Amina <b>Test</b>');
  for (const bad of ['123', 'abcdefghij', '09999999999999']) { await p.fill('[name=tel]', bad); await p.click('[type=submit]'); assert.ok(!(await p.isVisible('.sent')), bad); }
  await p.fill('[name=tel]', '0550 12 34 56'); await p.fill('[name=note]', 'voir http://spam.example'); await p.click('[type=submit]'); assert.ok(!(await p.isVisible('.sent')), 'links refused'); await p.fill('[name=note]', 'Plutôt le matin & vite');
  const [pop] = await Promise.all([c.waitForEvent('page'), p.click('[type=submit]')]); await pop.waitForURL(/wa\.me/); const u = new URL(pop.url()), m = u.searchParams.get('text'); assert.equal(u.pathname, '/213776111812');
  for (const x of ['Amina <b>Test</b>', '0550 12 34 56', 'Contrôle ou consultation', 'Mardi 05/01/2027', '09:30', 'Plutôt le matin & vite']) assert.ok(m.includes(x), x); assert.match(await p.textContent('.sent'), /pas encore un rendez-vous/); assert.equal(await p.getAttribute('.sent a', 'href'), pop.url());
  await p.check('[name=ml][value="1"]'); assert.ok(await p.isHidden('.sent')); assert.match(await p.textContent('#msg'), /الثلاثاء 05\/01\/2027/); assert.equal(await p.getAttribute('#msg', 'dir'), 'rtl');
  await p.evaluate(() => { document.querySelector('[name=website]').value = 'bot'; }); await p.click('[type=submit]'); assert.ok(await p.isHidden('.sent'), 'honeypot');
  await p.click('[data-lang][lang=ar]'); await p.waitForURL(/\/ar\/rendez-vous\/\?besoin=implants/); assert.ok(await p.isChecked('[name=ml][value="1"]'));
});
test('dental: browser: phone menu, reduced motion, photo sections appear only with photos', async t => {
  const b = await browser(t); if (!b) return; const B = await serve(t), p = await b.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }); await p.goto(B);
  await p.click('.top .burger'); assert.ok(await p.isVisible('#menu')); await p.click('#menu a[href$="#horaires"]'); await p.waitForSelector('#menu', { state: 'hidden', timeout: 2000 }); assert.match(p.url(), /#horaires$/); assert.equal(await p.locator('canvas.lit').count(), 0);
  const out = tmp(t), pd = tmp(t), mk = (id, kind, w, h, hero) => { for (const e of ['avif', 'webp']) fs.copyFileSync(path.join(ROOT, 'dental-src/static/silk.webp'), path.join(pd, `${id}-640.${e}`)); return { id, kind, w, h, hero, widths: [640], alt: [id + ' "fr"', id, id] }; };
  buildDental({ out, photoDir: pd, photos: [mk('a', 'reception', 1600, 1000, true), mk('b', 'facade', 900, 1200), mk('c', 'equipment', 1600, 1000)] });
  const B2 = await serve(t, out); await p.goto(B2 + 'ar/'); assert.equal(await p.locator('.photos').count(), 2); assert.equal(await p.locator('.hero-ph img').count(), 1); assert.equal(await p.locator('.street img').count(), 1); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.click('[data-zoom] >> nth=0'); assert.ok(await p.isVisible('dialog.zoom')); await p.keyboard.press('ArrowLeft'); assert.match(await p.getAttribute('.zoom img', 'src'), /\/c-640/); await p.keyboard.press('Escape'); assert.equal(await p.locator('dialog').count(), 0);
});

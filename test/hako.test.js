'use strict';
// HAKO PHONE shop (/hako-phone/): the committed pages match their source, have no dead links, and the cart / forms work in a real browser.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..'), { buildHako } = require('../scripts/build-hako');
const P = JSON.parse(fs.readFileSync(path.join(ROOT, 'hako-src/products.json'), 'utf8'));
const walk = (d, b = d, o = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p, b, o) : o.push(path.relative(b, p)); } return o.sort(); };
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
async function serve(t) { const s = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(e ? 'no' : b); }); }); await new Promise(k => s.listen(0, '127.0.0.1', k)); t.after(() => s.close()); return 'http://127.0.0.1:' + s.address().port; }

test('hako: committed pages equal a fresh build, in three languages', t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'hako-')); t.after(() => fs.rmSync(out, { recursive: true, force: true })); buildHako({ out });
  assert.deepEqual(walk(path.join(ROOT, 'hako-phone')), walk(out)); for (const f of walk(out)) assert.ok(fs.readFileSync(path.join(out, f)).equals(fs.readFileSync(path.join(ROOT, 'hako-phone', f))), f + ' drifted: run node scripts/build-hako.js');
});
test('hako: no dead internal links, no undefined text, right phone number, price only where one is set', () => {
  for (const f of walk(path.join(ROOT, 'hako-phone')).filter(f => f.endsWith('.html'))) { const h = fs.readFileSync(path.join(ROOT, 'hako-phone', f), 'utf8');
    assert.ok(!/undefined|NaN|\[object/.test(h), f); for (const m of h.matchAll(/wa\.me\/(\d+)/g)) assert.equal(m[1], '213776791906'); for (const m of h.matchAll(/href="tel:([^"]+)"/g)) assert.equal(m[1], '+213776791906');
    for (const m of h.matchAll(/\s(?:href|src|data-src)="(\/[^"]*)"/g)) { const u = m[1].split(/[?#]/)[0], p = path.join(ROOT, u); assert.ok(fs.existsSync(u.endsWith('/') ? path.join(p, 'index.html') : p), f + ' -> ' + u); }
    for (const m of h.matchAll(/ld\+json">(.*?)<\/script>/g)) { const d = JSON.parse(m[1]); if (d['@type'] === 'Product') assert.equal(!!d.offers, !!P.find(p => f.includes('/' + p.slug + '/') || f.startsWith('p/' + p.slug + '/')).price, f); } }
});
test('hako: browser: search, filter, cart, order message, repair forms, theme, no sideways scroll', async t => {
  let chromium; try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright is not installed'); } let b; try { b = await chromium.launch(); } catch { return t.skip('no browser'); } t.after(() => b.close());
  const B = await serve(t), errs = [];
  const open = async (w, h) => { const c = await b.newContext({ viewport: { width: w, height: h } }); await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.fulfill({ status: 200, contentType: 'text/html', body: 'ok' })); const p = await c.newPage(); p.on('pageerror', e => errs.push(String(e))); p.on('response', r => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); }); return p; };
  for (const [w, h] of [[390, 844], [820, 1180], [1440, 900]]) { const p = await open(w, h); for (const l of ['', 'en/', 'fr/']) for (const u of ['', 'products/', 'p/oraimo-spacebuds-air/', 'cart/', 'repair/', 'privacy/']) { await p.goto(B + '/hako-phone/' + l + u); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sideways scroll ${w} ${l}${u}`); } await p.context().close(); }
  const p = await open(390, 844), vis = () => p.locator('#list .card:visible').count();
  await p.goto(B + '/hako-phone/products/'); assert.equal(await vis(), P.length);
  await p.click('[data-c=power]'); assert.equal(await vis(), P.filter(x => x.cat === 'power').length); await p.fill('#find', 'anker'); assert.equal(await vis(), 1); await p.fill('#find', 'zzzz'); assert.equal(await vis(), 0); assert.ok(await p.isVisible('#none')); await p.click('#clear'); assert.equal(await vis(), P.length);
  await p.goto(B + '/hako-phone/p/oraimo-spacebuds-air/'); await p.click('[data-step="1"]'); await p.click('.th button:nth-child(2)'); assert.match(await p.getAttribute('.shots img', 'src'), /aircase/); await p.click('.row [data-add]'); assert.equal(await p.textContent('.cartb b'), '2');
  await p.goto(B + '/hako-phone/p/anker-325/'); await p.click('.row [data-add]');
  await p.goto(B + '/hako-phone/cart/'); assert.match(await p.textContent('#total'), /4,500/); assert.ok(await p.isVisible('#openp'));
  await p.click('#order [type=submit]'); assert.notEqual((await p.textContent('#order .err')).trim(), ''); assert.ok(!(await p.isVisible('.sent')));
  await p.fill('#order [name=name]', 'Test <b>'); await p.fill('#order [name=tel]', '123'); await p.click('#order [type=submit]'); assert.ok(!(await p.isVisible('.sent')), 'bad phone refused');
  await p.fill('#order [name=tel]', '0776 79 19 06'); await p.check('[value=home]'); await p.click('#order [type=submit]'); assert.ok(!(await p.isVisible('.sent')), 'delivery needs an address');
  await p.fill('[name=wilaya]', 'وهران'); await p.fill('[name=town]', 'وهران'); await p.fill('[name=street]', 'شارع 1');
  const [pop] = await Promise.all([p.context().waitForEvent('page'), p.click('#order [type=submit]')]); await pop.waitForURL(/wa\.me/); const msg = new URL(await p.getAttribute('.sent a', 'href')).searchParams.get('text'), ref = await p.textContent('#ref');
  assert.equal(decodeURIComponent(pop.url()).includes(ref), true); assert.match(ref, /^HK-[2-9A-HJ-NP-Z]{6}$/); for (const x of [ref, 'SpaceBuds Air × 2', '4,500', 'Anker 325 × 1', '0776 79 19 06', 'شارع 1', 'Test <b>']) assert.ok(msg.includes(x), x);
  await p.click('#done'); assert.ok(await p.isVisible('#empty'));
  await p.evaluate(() => localStorage.setItem('hako.cart', '{"nope":3,"anker-325":-2,"hoco-j100":"9e9","__proto__":1}')); await p.reload(); assert.equal(await p.textContent('.cartb b'), '20', 'a tampered cart is cleaned');
  await p.goto(B + '/hako-phone/fr/repair/'); for (const f of ['#fix', '#stat']) { await p.fill(f + ' [name=device]', 'Galaxy A16'); if (f === '#fix') await p.fill(f + ' [name=fault]', 'écran'); await p.fill(f + ' [name=name]', 'X'); await p.fill(f + ' [name=tel]', '+213776791906'); await p.click(f + ' [type=submit]'); assert.match(decodeURIComponent(await p.getAttribute(f + ' + .sent a', 'href')), /Galaxy A16/); }
  await p.click('#theme'); await p.reload(); assert.equal(await p.getAttribute('html', 'data-theme'), 'light');
  await p.goto(B + '/hako-phone/'); await p.click('#showmap'); assert.match(await p.getAttribute('.map iframe', 'src'), /^https:\/\/www\.google\.com\/maps/);
  assert.deepEqual(errs, []);
});

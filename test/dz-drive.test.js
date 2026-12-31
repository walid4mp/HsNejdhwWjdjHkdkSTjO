'use strict';
// DZ DRIVE: the public pages of the game.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (l, p) => fs.readFileSync(path.join(ROOT, l, 'apps/dz-drive', p, 'index.html'), 'utf8');
const LANGS = [['ar', '', 'rtl'], ['en', 'en', 'ltr'], ['fr', 'fr', 'ltr']], DOCS = ['privacy', 'terms', 'delete-account'];

test('DZ DRIVE: four public pages in three languages, linked and listed in the sitemap', () => {
  const map = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  for (const [lang, dir, d] of LANGS) for (const p of ['', ...DOCS]) {
    const h = read(dir, p), url = 'https://whsto.com/' + (dir ? dir + '/' : '') + 'apps/dz-drive/' + (p ? p + '/' : '');
    assert.ok(h.includes(`<html lang="${lang}" dir="${d}"`) && h.includes(`<link rel="canonical" href="${url}">`), url);
    assert.ok(/<title>[^<]*DZ DRIVE/.test(h) && h.includes('dz-og.jpg') && !h.includes('content="noindex"') && !h.includes('{{'), url);
    assert.ok(map.includes(`<loc>${url}</loc>`), 'sitemap: ' + url);
    if (p) { assert.ok(read(dir, '').includes(`href="/${dir ? dir + '/' : ''}apps/dz-drive/${p}/"`), dir + p); assert.match(h, /href="mailto:/); }
  }
});

test('DZ DRIVE: nine real pictures per language, and no store link before one exists', () => {
  const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed/content.json'), 'utf8')).apps.find(a => a.id === 'dz-drive');
  assert.equal(app.captions.length, 9); for (const f of [app.icon, app.poster, app.og_image]) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  for (const [lang, dir] of LANGS) { const h = read(dir, ''), shots = app.lang_screenshots[lang] || app.screenshots; assert.equal(shots.length, 9); for (const s of shots) assert.ok(fs.existsSync(path.join(ROOT, s)) && h.includes(s), s); if (!app.play_url) assert.ok(!/href="[^"]*play\.google/.test(h)); }
});

test('DZ DRIVE: the download button opens the download page, and the parts there make up exactly the listed APK', () => {
  const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed/content.json'), 'utf8')).apps.find(a => a.id === 'dz-drive');
  for (const [, dir] of LANGS) { const h = read(dir, ''); assert.ok(h.includes('data-store="apk"') && h.includes('href="' + app.apk_url + '"') && !h.includes('/dl/'), dir); }
  const D = path.join(ROOT, 'get/dz-drive'), list = JSON.parse(fs.readFileSync(path.join(D, 'list.json'), 'utf8')), sha = b => require('node:crypto').createHash('sha256').update(b).digest('hex');
  assert.equal(list.version, app.version);
  const parts = list.parts.map(([n, size, sum]) => { const b = fs.readFileSync(path.join(D, list.version, n)); assert.equal(b.length, size); assert.equal(sha(b), sum, n); return b; }), all = Buffer.concat(parts);
  assert.equal(all.length, list.size); assert.equal(sha(all), list.sha256);
});

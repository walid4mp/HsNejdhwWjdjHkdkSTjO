'use strict';
// WHSTO TILES: the public pages registered with Google Play.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (l, p) => fs.readFileSync(path.join(ROOT, l, 'apps/whsto-tiles', p, 'index.html'), 'utf8');
const LANGS = [['ar', '', 'rtl'], ['en', 'en', 'ltr'], ['fr', 'fr', 'ltr']], DOCS = ['privacy', 'terms', 'delete-account'];

test('WHSTO TILES: four public pages in three languages, linked and listed in the sitemap', () => {
  const map = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  for (const [lang, dir, d] of LANGS) for (const p of ['', ...DOCS]) {
    const h = read(dir, p), url = 'https://whsto.com/' + (dir ? dir + '/' : '') + 'apps/whsto-tiles/' + (p ? p + '/' : '');
    assert.ok(h.includes(`<html lang="${lang}" dir="${d}"`) && h.includes(`<link rel="canonical" href="${url}">`), url);
    assert.ok(/<title>[^<]*WHSTO TILES/.test(h) && h.includes('tiles-og.jpg') && !h.includes('content="noindex"') && !h.includes('{{'), url);
    assert.ok(map.includes(`<loc>${url}</loc>`), 'sitemap: ' + url);
    if (p) { assert.ok(read(dir, '').includes(`href="/${dir ? dir + '/' : ''}apps/whsto-tiles/${p}/"`), dir + p); assert.match(h, /href="mailto:/); }
  }
});

test('WHSTO TILES: eight real pictures per language, and no store link before one exists', () => {
  const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed/content.json'), 'utf8')).apps.find(a => a.id === 'whsto-tiles');
  assert.equal(app.captions.length, 8); for (const f of [app.icon, app.poster, app.og_image]) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  for (const [lang, dir] of LANGS) { const h = read(dir, ''), shots = app.lang_screenshots[lang] || app.screenshots; assert.equal(shots.length, 8); for (const s of shots) assert.ok(fs.existsSync(path.join(ROOT, s)) && h.includes(s), s); if (!app.play_url) assert.ok(!/href="[^"]*play\.google/.test(h)); }
});

test('WHSTO TILES: the download button points straight at the released APK', () => {
  const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed/content.json'), 'utf8')).apps.find(a => a.id === 'whsto-tiles');
  assert.ok(app.apk_url.startsWith('https://github.com/walid4mp/WHSTO-TILES/releases/download/v' + app.version + '/'));
  for (const [, dir] of LANGS) { const h = read(dir, ''); assert.ok(h.includes(`href="${app.apk_url}"`) && !h.includes('/dl/'), dir); }
});

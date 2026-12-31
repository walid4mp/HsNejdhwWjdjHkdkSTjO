'use strict';
// WHSTO Adventure: the public pages registered with Google Play.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (l, p) => fs.readFileSync(path.join(ROOT, l, 'apps/whsto-adventure', p, 'index.html'), 'utf8');
const LANGS = [['ar', '', 'rtl'], ['en', 'en', 'ltr'], ['fr', 'fr', 'ltr']], DOCS = ['privacy', 'terms', 'delete-account'];

test('WHSTO Adventure: four public pages in three languages, linked and listed in the sitemap', () => {
  const map = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  for (const [lang, dir, d] of LANGS) for (const p of ['', ...DOCS]) {
    const h = read(dir, p), url = 'https://whsto.com/' + (dir ? dir + '/' : '') + 'apps/whsto-adventure/' + (p ? p + '/' : '');
    assert.ok(h.includes(`<html lang="${lang}" dir="${d}"`) && h.includes(`<link rel="canonical" href="${url}">`), url);
    assert.ok(/<title>[^<]*WHSTO Adventure/.test(h) && h.includes('adventure-og.jpg') && !h.includes('content="noindex"') && !h.includes('{{'), url);
    assert.ok(map.includes(`<loc>${url}</loc>`), 'sitemap: ' + url);
    if (p) { assert.ok(read(dir, '').includes(`href="/${dir ? dir + '/' : ''}apps/whsto-adventure/${p}/"`), dir + p); assert.match(h, /href="mailto:/); }
  }
});

test('WHSTO Adventure: eight real pictures, and no store link before one exists', () => {
  const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed/content.json'), 'utf8')).apps.find(a => a.id === 'whsto-adventure');
  assert.equal(app.screenshots.length, 8); assert.equal(app.captions.length, 8);
  for (const f of [app.icon, app.poster, app.og_image, ...app.screenshots]) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  for (const [, dir] of LANGS) { const h = read(dir, ''); assert.ok(h.includes('class="shots shots-wide"')); for (const s of app.screenshots) assert.ok(h.includes(s), s); if (!app.play_url) assert.ok(!/href="[^"]*play\.google/.test(h)); }
});

'use strict';
// WarheX: the public pages registered with Google Play.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (l, p) => fs.readFileSync(path.join(ROOT, l, 'apps/warhex', p, 'index.html'), 'utf8');
const LANGS = [['ar', '', 'rtl'], ['en', 'en', 'ltr'], ['fr', 'fr', 'ltr']], DOCS = ['privacy', 'terms', 'delete-account'];

test('WarheX: four public pages in three languages, linked and listed in the sitemap', () => {
  const map = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  for (const [lang, dir, d] of LANGS) for (const p of ['', ...DOCS]) {
    const h = read(dir, p), url = 'https://whsto.com/' + (dir ? dir + '/' : '') + 'apps/warhex/' + (p ? p + '/' : '');
    assert.ok(h.includes(`<html lang="${lang}" dir="${d}"`) && h.includes(`<link rel="canonical" href="${url}">`), url);
    assert.ok(/<title>[^<]*WarheX/.test(h) && h.includes('warhex-og.jpg') && !h.includes('content="noindex"') && !h.includes('{{'), url);
    assert.ok(map.includes(`<loc>${url}</loc>`), 'sitemap: ' + url);
    if (p) { assert.ok(read(dir, '').includes(`href="/${dir ? dir + '/' : ''}apps/warhex/${p}/"`), dir + p); assert.match(h, /href="mailto:/); }
  }
});

test('WarheX: eight real pictures, and no store link before one exists', () => {
  const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed/content.json'), 'utf8')).apps.find(a => a.id === 'warhex');
  assert.equal(app.screenshots.length, 8); assert.equal(app.captions.length, 8);
  for (const f of [app.icon, app.poster, app.og_image, ...app.screenshots]) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  for (const [, dir] of LANGS) { const h = read(dir, ''); assert.ok(h.includes('class="shots"')); for (const s of app.lang_screenshots[dir || 'ar']) assert.ok(h.includes(s), s); if (!app.play_url) assert.ok(!/href="[^"]*play\.google/.test(h)); }
});

test('WarheX: only the deletion page may talk to the game server', () => {
  const api = 'https://warhex-game-server.onrender.com';
  for (const [, dir] of LANGS) for (const p of ['', ...DOCS]) { const csp = /connect-src([^;]*);/.exec(read(dir, p))[1]; assert.equal(csp.includes(api), p === 'delete-account', dir + p); }
  assert.ok(read('', 'delete-account').includes(`data-api="${api}"`));
});

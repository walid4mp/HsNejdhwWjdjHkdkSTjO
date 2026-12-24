'use strict';
// The character on the home page: real destinations, words in every language, and files that exist.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const pages = { ar: 'index.html', en: 'en/index.html', fr: 'fr/index.html' };

for (const [lang, file] of Object.entries(pages)) {
  test(`home (${lang}): every card around the character is a link to a page that exists`, () => {
    const html = read(file), cards = [...html.matchAll(/<a class="mcard" href="([^"]+)"[^>]*data-say="([^"]+)"/g)];
    assert.ok(cards.length >= 5);
    for (const [, href, say] of cards) {
      assert.ok(fs.existsSync(path.join(ROOT, href, 'index.html')), href);
      assert.ok(say.length > 5);
    }
  });
  test(`home (${lang}): title, chat button and places are there without scripts`, () => {
    const html = read(file);
    assert.match(html, /<h1 id="hero-title" class="mtitle">[^<]*WHSTO AI<\/h1>/);
    assert.match(html, /href="https:\/\/whsto\.com\/ai\/"/);
    assert.match(html, /class="mstill" src="\/assets\/mascot\/wave-still\.webp" alt="[^"]{10,}"/);
    assert.equal((html.match(/ data-mascot="/g) || []).length, 3);
    assert.doesNotMatch(html, /home\.(mascot|hero)\./);
  });
}
test('the character files are published, small enough, and need nothing the security policy forbids', () => {
  const dir = path.join(ROOT, 'assets/mascot');
  assert.ok(fs.statSync(path.join(dir, 'mascot.glb')).size < 1.8e6);
  assert.ok(fs.statSync(path.join(dir, 'mascot.js')).size < 7e5);
  for (const s of ['idle', 'wave', 'thumbsUp', 'present', 'excited', 'sleep', 'walk']) for (const k of ['', '-still']) assert.ok(fs.existsSync(path.join(dir, `${s}${k}.webp`)), s + k);
  const glb = fs.readFileSync(path.join(dir, 'mascot.glb')), json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  assert.deepEqual(json.extensionsRequired, ['KHR_mesh_quantization']);
  assert.equal((json.images || []).length, 0);
  assert.equal(json.animations.length, 11);
});

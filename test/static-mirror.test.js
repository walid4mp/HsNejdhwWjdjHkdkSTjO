'use strict';
// The repository root is a static mirror of the site (for hosts that only serve files, e.g. GitHub Pages).
// These tests make sure it never drifts from the server's own output, never carries the old brand, has no dead internal links,
// and that exporting a LIVE data folder is read-only, correct and complete.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const { exportStatic, MIRRORED } = require(path.join(ROOT, 'scripts/export-static'));
const { start, owner, PNG, APK } = require('./helpers');

const tmp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'whsto-m-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const walk = (dir, base = dir, out = []) => { if (!fs.existsSync(dir)) return out; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, base, out); else out.push(path.relative(base, p).split(path.sep).join('/')); } return out; };
const norm = (rel, buf) => (rel === 'sitemap.xml' ? Buffer.from(buf.toString('utf8').replace(/<lastmod>[^<]*<\/lastmod>/g, '<lastmod>DATE</lastmod>')) : buf);
const isText = rel => /\.(html|css|js|xml|txt|webmanifest|json|svg)$/i.test(rel);
const PAGE_DIRS = ['apps', 'about', 'news', 'services', 'support', 'contact', 'legal', 'privacy', 'terms', 'tikboz', 'tikboost', 'admin', 'en', 'fr'];

let fresh = null;                                   // one export of the seed, shared by the read-only checks below
const seedExport = async t => { if (!fresh) { const out = fs.mkdtempSync(path.join(os.tmpdir(), 'whsto-seed-')); fresh = { out, written: await exportStatic({ out }) }; process.on('exit', () => fs.rmSync(out, { recursive: true, force: true })); } return fresh; };

test('the committed mirror equals a fresh export (only the sitemap date may differ) and has no stale pages or assets', async t => {
  const { out, written } = await seedExport(t); const drift = [];
  for (const rel of written) { const b = path.join(ROOT, rel); if (!fs.existsSync(b)) { drift.push('missing in repo: ' + rel); continue; } if (!norm(rel, fs.readFileSync(path.join(out, rel))).equals(norm(rel, fs.readFileSync(b)))) drift.push('differs: ' + rel); }
  const stale = []; for (const d of [...MIRRORED, ...PAGE_DIRS]) for (const f of walk(path.join(ROOT, d))) if (!written.includes(d + '/' + f)) stale.push(d + '/' + f);
  for (const f of ['index.html', '404.html', 'robots.txt', 'sitemap.xml', 'site.webmanifest', 'favicon.ico', 'admin.html']) if (!written.includes(f)) stale.push('not produced by the exporter: ' + f);
  assert.deepEqual(drift, [], 'the repository root drifted from the server output — run: node scripts/export-static.js');
  assert.deepEqual(stale, [], 'stale files in the mirror — run: node scripts/export-static.js');
  assert.ok(written.length >= 50, 'expected the whole site, got ' + written.length + ' files');
});

test('no trace of the old brand in the mirror; in the sources only the compatibility code mentions it', async t => {
  const { out, written } = await seedExport(t); const hits = [];
  for (const rel of written) if (isText(rel) && /tikboost/i.test(fs.readFileSync(path.join(out, rel), 'utf8'))) hits.push(rel);
  assert.deepEqual(hits, [], 'old brand name found in exported files');
  assert.ok(!fs.existsSync(path.join(ROOT, 'assets', 'tikboost')) && !fs.existsSync(path.join(ROOT, 'public', 'assets', 'tikboost')), 'no old-brand image folder');
  assert.deepEqual(walk(path.join(ROOT, 'assets')).concat(walk(path.join(ROOT, 'public', 'assets'))).filter(f => /tikboost/i.test(f)), [], 'no old-brand file names in assets');
  // the old URL keeps working for people and for the privacy-policy link registered in Google Play
  for (const [rel, to] of [['tikboost/index.html', '/tikboz/'], ['tikboost/privacy/index.html', '/tikboz/privacy/'], ['tikboost/terms/index.html', '/tikboz/terms/']]) {
    const h = fs.readFileSync(path.join(ROOT, rel), 'utf8'); assert.ok(h.includes('<link rel="canonical" href="https://whsto.com' + to + '">') && h.includes('http-equiv="refresh" content="0; url=' + to + '"') && h.includes('location.replace("' + to + '")') && h.includes('noindex'), rel);
  }
  assert.deepEqual(walk(path.join(ROOT, 'tikboost')).sort(), ['index.html', 'privacy/index.html', 'terms/index.html'], 'tikboost/ holds redirect stubs only');
  // sources: only these files may mention the old name, each for a stated reason (reserved slug, redirect, importer of old data, exporter stubs, old_slugs)
  const ALLOWED = new Set(['lib/model.js', 'lib/render.js', 'lib/legacy.js', 'scripts/export-static.js', 'seed/content.json', 'README_AR.md', 'CHANGES_SITE.md']);
  const roots = ['lib', 'scripts', 'seed', 'views', 'public', 'server.js', 'package.json', 'render.yaml', 'README_AR.md', 'CHANGES_SITE.md', 'admin.html']; const src = [];
  for (const r of roots) { const p = path.join(ROOT, r); if (!fs.existsSync(p)) continue; if (fs.statSync(p).isDirectory()) walk(p).forEach(f => src.push(r + '/' + f)); else src.push(r); }
  const bad = src.filter(f => isText(f) || /\.md$|\.ya?ml$/.test(f)).filter(f => /tikboost/i.test(fs.readFileSync(path.join(ROOT, f), 'utf8')) && !ALLOWED.has(f));
  assert.deepEqual(bad, [], 'unexpected mentions of the old brand name');
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed', 'content.json'), 'utf8')); const lines = JSON.stringify(seed, null, 1).split('\n').filter(l => /tikboost/i.test(l));
  assert.deepEqual(lines.map(l => l.trim()), ['"tikboost"'], 'in the seed the old name appears once, as the old slug of the TIKBOZ page (for 301 redirects)');
});

test('every internal link, image, script, stylesheet and CSS url() in the mirror points at a file that exists', async t => {
  const { out, written } = await seedExport(t); const missing = []; const have = new Set(written);
  const exists = p => { p = p.split(/[?#]/)[0]; if (p === '' || p === '/') return true; if (p.startsWith('/hako-phone/')) return fs.existsSync(path.join(ROOT, p, 'index.html')); /* standalone shop, built by scripts/build-hako.js */ const rel = decodeURIComponent(p.replace(/^\//, '')); return have.has(rel) || have.has(rel.replace(/\/?$/, '/') + 'index.html'); };
  for (const rel of written.filter(f => f.endsWith('.html') && f !== 'admin.html' && f !== 'admin/index.html')) {
    const html = fs.readFileSync(path.join(out, rel), 'utf8');
    for (const m of html.matchAll(/\s(?:href|src|poster)="([^"]*)"/g)) { const u = m[1]; if (!u.startsWith('/') || u.startsWith('//')) continue; if (!exists(u)) missing.push(rel + ' -> ' + u); }
    assert.ok(!/href="\/dl\//.test(html), rel + ': no counted-download link may remain in a static page unless it was rewritten');
    if (rel !== '404.html') assert.ok(/<link rel="canonical" href="https:\/\/whsto\.com\//.test(html), rel + ': canonical');            // a 404 page declares no canonical URL
    const lang = /^(en|fr)\//.test(rel) ? rel.slice(0, 2) : 'ar';
    if (!/^tikboost\//.test(rel)) assert.ok(new RegExp('<html lang="' + lang + '" dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '"').test(html), rel + ': language/direction (redirect stubs are checked in the previous test)');
  }
  for (const rel of written.filter(f => f.endsWith('.css'))) for (const m of fs.readFileSync(path.join(out, rel), 'utf8').matchAll(/url\(\s*(['"]?)(\/[^)'"]+)\1\s*\)/g)) if (!exists(m[2])) missing.push(rel + ' -> ' + m[2]);
  assert.deepEqual(missing, [], 'dead internal references');
  const sm = fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8'); for (const m of sm.matchAll(/<loc>https:\/\/whsto\.com([^<]*)<\/loc>/g)) assert.ok(exists(m[1]), 'sitemap entry without a page: ' + m[1]);
  assert.match(fs.readFileSync(path.join(out, '404.html'), 'utf8'), /<meta name="robots" content="noindex">/);
  assert.equal(fs.readFileSync(path.join(out, 'admin.html'), 'utf8'), fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8')); assert.equal(fs.readFileSync(path.join(out, 'admin/index.html'), 'utf8'), fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8'), '/admin and /admin/ both show the diagnostic page on a static host');
  assert.ok(!/<input[^>]*type="password"/i.test(fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8')), 'the static fallback never shows a fake login form');
  for (const f of ['CNAME', '.nojekyll']) assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' (GitHub Pages custom domain) is kept'); assert.equal(fs.readFileSync(path.join(ROOT, 'CNAME'), 'utf8').trim(), 'whsto.com');
});

test('exporting a LIVE data folder: published content only, uploads copied, counted download links made direct, live files never touched', async t => {
  const srv = await start(); t.after(async () => { await srv.close(); srv.cleanup(); }); const o = await owner(srv); const out = tmp(t);
  const up = async (name, buf) => (await o.raw('POST', '/api/admin/upload?filename=' + encodeURIComponent(name), { rawBody: buf })).json;
  const icon = await up('icon.png', PNG), apk = await up('build.apk', APK), unused = await up('unused.png', PNG);
  const base = { tagline: { ar: 'تطبيق', en: 'App' }, description: { ar: 'وصف', en: 'Desc' }, url_mode: 'apps' };
  assert.equal((await o.post('/api/admin/apps', { ...base, slug: 'local-apk', name: 'Local APK', icon: icon.url, apk_url: apk.url })).status, 200);
  assert.equal((await o.post('/api/admin/apps', { ...base, slug: 'ext-apk', name: 'External APK', apk_url: 'https://downloads.example.test/ext.apk', play_url: 'https://play.google.com/store/apps/details?id=ext' })).status, 200);
  assert.equal((await o.put('/api/admin/site', { contact: { email: 'published@example.test', whatsapp: '+213 555 12 34 56' } })).status, 200); assert.equal((await o.post('/api/admin/publish', { confirm: true })).status, 200);
  assert.equal((await o.put('/api/admin/site', { contact: { email: 'draft-only@example.test' } })).status, 200, 'an unpublished draft edit');
  srv.S.sessions.flush(); const files = ['users.json', 'sessions.json', 'audit.jsonl', 'content/draft.json', 'content/published.json', 'secret.key'].map(f => path.join(srv.dataDir, f)); const snap = () => files.map(f => [fs.readFileSync(f).toString('base64'), fs.statSync(f).mtimeMs]);
  const before = snap(); fs.writeFileSync(path.join(out, 'stale.txt'), 'x'); fs.mkdirSync(path.join(out, 'uploads'), { recursive: true }); fs.writeFileSync(path.join(out, 'uploads', 'stale-upload.png'), 'x');
  const logs = []; const written = await exportStatic({ out, data: srv.dataDir, log: m => logs.push(m) });
  assert.deepEqual(snap(), before, 'the live data folder is byte-for-byte and mtime-for-mtime untouched by the export');
  const home = fs.readFileSync(path.join(out, 'index.html'), 'utf8'); assert.ok(home.includes('mailto:published@example.test') && home.includes('https://wa.me/213555123456')); assert.ok(!home.includes('draft-only@example.test'), 'the unpublished draft is not exported');
  assert.ok(written.includes('uploads/' + icon.name) && written.includes('uploads/' + apk.name) && !written.includes('uploads/' + unused.name), 'only uploads the published content refers to are copied'); assert.deepEqual(fs.readFileSync(path.join(out, 'uploads', icon.name)), PNG); assert.deepEqual(fs.readFileSync(path.join(out, 'uploads', apk.name)), APK);
  assert.ok(!fs.existsSync(path.join(out, 'uploads', 'stale-upload.png')), 'stale uploads are removed'); assert.ok(fs.existsSync(path.join(out, 'stale.txt')), 'files outside the mirrored folders are never deleted');
  const local = fs.readFileSync(path.join(out, 'apps', 'local-apk', 'index.html'), 'utf8'), ext = fs.readFileSync(path.join(out, 'apps', 'ext-apk', 'index.html'), 'utf8');
  assert.ok(local.includes('href="' + apk.url + '"') && !local.includes('/dl/'), 'uploaded APK: direct link to the copied file'); assert.ok(ext.includes('href="https://downloads.example.test/ext.apk"') && ext.includes('href="https://play.google.com/store/apps/details?id=ext"') && !ext.includes('/dl/'), 'external APK + Google Play');
  for (const f of ['index.html', 'apps/local-apk/index.html']) for (const m of fs.readFileSync(path.join(out, f), 'utf8').matchAll(/\s(?:href|src)="(\/uploads\/[^"]+)"/g)) assert.ok(written.includes(m[1].slice(1)), f + ' links to ' + m[1] + ' which is in the mirror');
  assert.ok(written.some(f => f === 'apps/local-apk/index.html') && fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8').includes('/apps/ext-apk/'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'js', 'config.js'), 'utf8').replace(/^window\.WHSTO_CONFIG=/, '').replace(/;$/, '')).contact.email, 'published@example.test');
  // a folder that has never been published is a clear error, not an empty site
  await assert.rejects(exportStatic({ out: tmp(t), data: tmp(t) }), /no published content/);
});

test('Kawn Library has public privacy, terms and account-deletion pages in every language', () => {
  for (const l of ['', 'en/', 'fr/']) for (const k of ['privacy', 'terms', 'delete-account']) {
    const html = fs.readFileSync(path.join(ROOT, l + 'apps/kawn-library/' + k + '/index.html'), 'utf8');
    assert.match(html, /<h2 id="s1">/); assert.doesNotMatch(html, /\{\{|class="fallback"/);
    if (k !== 'terms') assert.ok(html.includes(`/${l}apps/kawn-library/`));
  }
  assert.match(fs.readFileSync(path.join(ROOT, 'apps/kawn-library/delete-account/index.html'), 'utf8'), /href="mailto:/);
});

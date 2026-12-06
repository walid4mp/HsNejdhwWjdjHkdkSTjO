'use strict';
/**
 * Static mirror exporter.
 *
 * The live site is rendered by server.js (Node). Some hosts can only serve plain files (GitHub Pages, cPanel…), so this script
 * renders the PUBLISHED content through the very same server code and writes it as ordinary HTML files. The repository root is the
 * mirror; the test `test/static-mirror.test.js` fails when the committed root drifts from what this script produces.
 *
 *   node scripts/export-static.js                       # content = seed/content.json (the repository default), out = repo root
 *   node scripts/export-static.js --data /path/to/data  # content = the live published.json of a server's DATA_DIR (read-only; uploads it refers to are copied to uploads/)
 *   node scripts/export-static.js --out ./dist
 *
 * What static hosting can NOT do (admin panel, contact-form storage, live statistics, counted downloads): see README_AR.md.
 */
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const { createApp } = require(path.join(ROOT, 'server.js'));

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const MIRRORED = ['assets', 'css', 'js'];                       // directories copied 1:1 from public/ (extra files in the target are removed)
const SINGLE = ['favicon.ico'];

const wipe = d => fs.rmSync(d, { recursive: true, force: true });
function walk(dir, base = dir, out = []) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, base, out); else out.push(path.relative(base, p)); } return out; }
function mirrorDir(src, dst) { wipe(dst); for (const f of walk(src)) { fs.mkdirSync(path.dirname(path.join(dst, f)), { recursive: true }); fs.copyFileSync(path.join(src, f), path.join(dst, f)); } }
const write = (out, rel, data) => { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** HTML stub for a moved URL (static hosts cannot send a 301). */
function redirectStub(origin, to) {
  const url = origin + to;
  return `<!doctype html><html lang="ar"><head><meta charset="utf-8"><title>WHSTO</title><meta name="robots" content="noindex"><link rel="canonical" href="${esc(url)}">`
    + `<meta http-equiv="refresh" content="0; url=${esc(to)}"><script>location.replace(${JSON.stringify(to)})</script></head><body><p><a href="${esc(to)}">${esc(to)}</a></p></body></html>\n`;
}

async function exportStatic({ out = ROOT, data = '', log = () => {} } = {}) {
  // The export always runs on a private temp copy: only content/published.json is read from a live DATA_DIR, nothing in it is ever written
  // (booting a second server on the live folder could rewrite sessions.json and sign the administrators out).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'whsto-export-'));
  if (data) {
    const pf = path.join(data, 'content', 'published.json');
    if (!fs.existsSync(pf)) { wipe(tmp); throw new Error('export: no published content found in ' + data + ' (expected content/published.json)'); }
    fs.mkdirSync(path.join(tmp, 'content'), { recursive: true }); fs.copyFileSync(pf, path.join(tmp, 'content', 'published.json'));
  }
  const quiet = { log() {}, warn() {}, error: console.error };
  const app = await createApp({ dataDir: tmp, env: { SITE_URL: process.env.SITE_URL || 'https://whsto.com' }, log: quiet });
  const port = await app.listen(0, '127.0.0.1'); const B = 'http://127.0.0.1:' + port;
  const get = async p => { const r = await fetch(B + p, { redirect: 'manual' }); return { status: r.status, loc: r.headers.get('location'), text: await r.text() }; };
  const written = [];
  const put = (rel, data) => { write(out, rel, data); written.push(rel); };
  try {
    const content = app.S.store.published();
    // Counted download links (/dl/<slug>) need the Node server; a static host gets the direct target instead (https link or a copied /uploads file)
    const direct = {}; for (const a of content.apps || []) if (a.show !== false && a.show_download !== false && a.apk_url) direct[a.slug] = a.apk_url;
    const staticLinks = html => html.replace(/href="\/dl\/([a-z0-9-]+)"/g, (m, slug) => (direct[slug] ? 'href="' + esc(direct[slug]) + '"' : m));
    // 1) every public page: the sitemap lists them; the contact page is added explicitly
    const sm = (await get('/sitemap.xml')).text; const origin = app.S.origin;
    const paths = new Set(['/', '/contact/']);
    for (const m of sm.matchAll(/<loc>([^<]+)<\/loc>/g)) paths.add(m[1].replace(origin, '').replace(/&amp;/g, '&'));
    for (const p of [...paths].sort()) {
      const r = await get(p);
      if (r.status !== 200) throw new Error('export: ' + p + ' answered ' + r.status);
      put(p === '/' ? 'index.html' : path.posix.join(p, 'index.html').replace(/^\//, ''), staticLinks(r.text));
    }
    // 2) moved URLs (old brand slug, old per-app slugs) -> redirect stubs
    const moved = new Set(['/tikboost/', '/tikboost/privacy/', '/tikboost/terms/']);
    for (const a of content.apps || []) for (const o of a.old_slugs || []) for (const tail of ['', 'privacy/', 'terms/']) { moved.add('/' + o + '/' + tail); if (a.url_mode === 'apps') moved.add('/apps/' + o + '/' + tail); }
    for (const p of [...moved].sort()) { const r = await get(p); if (r.status === 301 && r.loc) put(path.posix.join(p, 'index.html').replace(/^\//, ''), redirectStub(origin, r.loc)); }
    // 3) 404 + generated text files
    const nf = await get('/__not-found-' + Date.now() + '/'); put('404.html', nf.text);
    for (const f of ['sitemap.xml', 'robots.txt', 'site.webmanifest']) put(f, (await get('/' + f)).text);
    // 4) static assets, mirrored 1:1 from public/ (this is also what removes stale old-brand files)
    for (const d of MIRRORED) { mirrorDir(path.join(ROOT, 'public', d), path.join(out, d)); for (const f of walk(path.join(ROOT, 'public', d))) written.push(path.posix.join(d, f.split(path.sep).join('/'))); }
    for (const f of SINGLE) { fs.copyFileSync(path.join(ROOT, 'public', f), path.join(out, f)); written.push(f); }
    // uploaded images / videos / APKs that the published content refers to (only when exporting a live data folder; the folder is mirrored like assets/)
    if (data) {
      wipe(path.join(out, 'uploads'));
      const used = [...new Set((JSON.stringify(content).match(/\/uploads\/[\w.-]+/g) || []).map(x => x.slice('/uploads/'.length)))].sort();
      for (const f of used) {
        const src = path.join(data, 'uploads', f);
        if (!f.startsWith('.') && fs.existsSync(src)) put('uploads/' + f, fs.readFileSync(src)); else log('warning: the published content refers to /uploads/' + f + ' but the file is missing');
      }
    }
    // the admin diagnostic page (admin.html is maintained by hand): /admin and /admin/ both explain why the panel needs the Node server
    const adm = fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8'); put('admin.html', adm); put('admin/index.html', adm);
    // js/config.js is generated (compat shim for cached pages), not part of public/js: written after the mirror so the wipe cannot remove it
    put('js/config.js', (await get('/js/config.js')).text);
  } finally { await app.close(); wipe(tmp); }
  log('exported ' + written.length + ' files into ' + out);
  return written.sort();
}

module.exports = { exportStatic, MIRRORED, SINGLE };

if (require.main === module) {
  exportStatic({ out: path.resolve(arg('out', ROOT)), data: arg('data', '') ? path.resolve(arg('data')) : '', log: console.log }).catch(e => { console.error(e); process.exit(1); });
}

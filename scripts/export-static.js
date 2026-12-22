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
 * Static pages talk to the Portal API (site.api_url) for the anonymous analytics beacon and the contact form; /admin forwards to the
 * panel on that API. Without an API URL the pages still work fully (contact falls back to e-mail, no analytics).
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

/** /admin on GitHub Pages: forwards to the real panel served by the Portal API (first-party cookies on the API's own origin). */
function adminLauncher(api) {
  const target = api ? api.replace(/\/+$/, '') + '/admin/' : '';
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>WHSTO Admin</title>`
    + (target ? `<meta http-equiv="refresh" content="0; url=${esc(target)}"><link rel="canonical" href="${esc(target)}">` : '')
    + `<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#090b16;color:#f4f6ff;font:16px/1.7 system-ui,"Segoe UI",Tahoma,sans-serif;padding:20px}main{max-width:560px;text-align:center}a{color:#d9ac45}</style></head><body><main>`
    + (target
      ? `<h1>WHSTO Admin</h1><p>جارٍ التحويل إلى لوحة التحكم الآمنة… · Redirecting to the secure admin panel…</p><p><a href="${esc(target)}">${esc(target)}</a></p>`
      : `<h1>WHSTO Admin</h1><p>لوحة التحكم تعمل على خادم الـ API الخاص بالبوابة وليس على GitHub Pages. لم يُضبط رابطها بعد في إعدادات الموقع.</p><p lang="en" dir="ltr">The admin panel runs on the portal's API server, not on GitHub Pages. Its address has not been configured yet.</p>`)
    + `</main></body></html>\n`;
}

/** HTML stub for a moved URL (static hosts cannot send a 301). */
function redirectStub(origin, to) {
  const url = origin + to;
  const lang = /^\/(en|fr)\//.test(to) ? to.slice(1, 3) : 'ar';
  return `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>WHSTO</title><meta name="robots" content="noindex"><link rel="canonical" href="${esc(url)}">`
    + `<meta http-equiv="refresh" content="0; url=${esc(to)}"><script>location.replace(${JSON.stringify(to)})</script></head><body><p><a href="${esc(to)}">${esc(to)}</a></p></body></html>\n`;
}

async function exportStatic({ out = ROOT, data = '', siteUrl = '', log = () => {} } = {}) {
  // The export always runs on a private temp copy: only content/published.json is read from a live DATA_DIR, nothing in it is ever written
  // (booting a second server on the live folder could rewrite sessions.json and sign the administrators out).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'whsto-export-'));
  if (data) {
    const pf = path.join(data, 'content', 'published.json');
    if (!fs.existsSync(pf)) { wipe(tmp); throw new Error('export: no published content found in ' + data + ' (expected content/published.json)'); }
    fs.mkdirSync(path.join(tmp, 'content'), { recursive: true }); fs.copyFileSync(pf, path.join(tmp, 'content', 'published.json'));
  }
  const quiet = { log() {}, warn() {}, error: console.error };
  const app = await createApp({ dataDir: tmp, env: { SITE_URL: siteUrl || process.env.SITE_URL || 'https://whsto.com', STATIC_EXPORT: '1' }, log: quiet });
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
    for (const a of content.apps || []) for (const o of a.old_slugs || []) for (const pre of ['', '/en', '/fr']) for (const tail of ['', 'privacy/', 'terms/']) { moved.add(pre + '/' + o + '/' + tail); if (a.url_mode === 'apps') moved.add(pre + '/apps/' + o + '/' + tail); }
    for (const p of [...moved].sort()) { const r = await get(p); if (r.status === 301 && r.loc && (await get(r.loc)).status === 200) put(path.posix.join(p, 'index.html').replace(/^\//, ''), redirectStub(origin, r.loc)); }
    // 3) 404 + generated text files
    const nf = await get('/__not-found-' + Date.now() + '/'); put('404.html', nf.text);
    for (const f of ['sitemap.xml', 'robots.txt', 'site.webmanifest']) put(f, (await get('/' + f)).text);
    // 4) static assets, mirrored 1:1 from public/ (this is also what removes stale old-brand files)
    for (const d of MIRRORED) { mirrorDir(path.join(ROOT, 'public', d), path.join(out, d)); for (const f of walk(path.join(ROOT, 'public', d))) written.push(path.posix.join(d, f.split(path.sep).join('/'))); }
    for (const f of SINGLE) { fs.copyFileSync(path.join(ROOT, 'public', f), path.join(out, f)); written.push(f); }
    // uploaded images / videos / APKs that the published content refers to: from the live data folder, or (repository export) from the
    // uploads/ folder a previous publish committed. Files are read before the folder is replaced, so exporting onto itself is safe.
    const used = [...new Set((JSON.stringify(content).match(/\/uploads\/[\w.-]+/g) || []).map(x => x.slice('/uploads/'.length)))].sort();
    const srcDir = data ? path.join(data, 'uploads') : path.join(ROOT, 'uploads'), keep = new Map();
    for (const f of used) { const src = path.join(srcDir, f); if (!f.startsWith('.') && fs.existsSync(src)) keep.set(f, fs.readFileSync(src)); else log('warning: the published content refers to /uploads/' + f + ' but the file is missing'); }
    wipe(path.join(out, 'uploads'));
    for (const [f, buf] of keep) put('uploads/' + f, buf);
    // /admin on the static host: a small launcher that sends the administrator to the panel on the Portal API (never a login form here)
    const adm = adminLauncher(content.site && content.site.api_url); put('admin.html', adm); put('admin/index.html', adm);
    // js/config.js is generated (compat shim for cached pages), not part of public/js: written after the mirror so the wipe cannot remove it
    put('js/config.js', (await get('/js/config.js')).text);
  } finally { await app.close(); wipe(tmp); }
  log('exported ' + written.length + ' files into ' + out);
  return written.sort();
}

module.exports = { exportStatic, adminLauncher, MIRRORED, SINGLE };

if (require.main === module) {
  exportStatic({ out: path.resolve(arg('out', ROOT)), data: arg('data', '') ? path.resolve(arg('data')) : '', log: console.log }).catch(e => { console.error(e); process.exit(1); });
}

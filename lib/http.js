'use strict';
// Tiny HTTP helpers on node:http (no express).
const fs = require('fs'), path = require('path');

class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.apk': 'application/vnd.android.package-archive', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const cookies = req => { const o = {}; for (const p of String(req.headers.cookie || '').split(/;\s*/)) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i)] = p.slice(i + 1); } return o; };
function send(res, status, body, headers) { if (res.headersSent) return; res.writeHead(status, Object.assign({ 'Content-Length': Buffer.byteLength(body) }, headers)); res.end(body); }
const json = (res, status, obj, headers) => send(res, status, JSON.stringify(obj), Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, headers));
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const cl = Number(req.headers['content-length']); if (cl > limit) return reject(new HttpError(413, 'الطلب كبير جدًا'));
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limit) { reject(new HttpError(413, 'الطلب كبير جدًا')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject);
  });
}
async function readJsonBody(req, limit = 1048576) {
  const b = await readBody(req, limit); if (!b.length) return {};
  try { return JSON.parse(b.toString('utf8')); } catch (e) { throw new HttpError(400, 'JSON غير صالح'); }
}
// Serve a file with ETag/Last-Modified, Range support and the given headers.
function serveFile(req, res, file, { headers = {}, cache = 'public, max-age=3600', attachment = '' } = {}) {
  let st; try { st = fs.statSync(file); } catch (e) { return false; }
  if (!st.isFile()) return false;
  const ext = path.extname(file).toLowerCase(); const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const h = Object.assign({ 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache, ETag: etag, 'Last-Modified': st.mtime.toUTCString(), 'Accept-Ranges': 'bytes' }, headers);
  if (attachment) h['Content-Disposition'] = `attachment; filename="${attachment.replace(/[^\w.-]/g, '_')}"`;
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); res.end(); return true; }
  let start = 0, end = st.size - 1, status = 200; const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (r && (r[1] || r[2])) {
    if (r[1]) { start = +r[1]; if (r[2]) end = Math.min(+r[2], end); } else { start = Math.max(0, st.size - +r[2]); }
    if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); res.end(); return true; }
    status = 206; h['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
  }
  h['Content-Length'] = end - start + 1; res.writeHead(status, h);
  if (req.method === 'HEAD') { res.end(); return true; }
  fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res); return true;
}
// Resolve rel inside base (no traversal, no dotfiles). Returns absolute path or null.
function safeJoin(base, rel) {
  let d; try { d = decodeURIComponent(rel); } catch (e) { return null; }
  if (d.includes('\0') || d.includes('\\')) return null;
  const parts = d.split('/').filter(Boolean); if (parts.some(p => p === '..' || p.startsWith('.'))) return null;
  const f = path.join(base, ...parts); return f.startsWith(base + path.sep) ? f : null;
}
module.exports = { HttpError, MIME, cookies, send, json, readBody, readJsonBody, serveFile, safeJoin };

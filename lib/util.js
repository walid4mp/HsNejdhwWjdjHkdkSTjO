'use strict';
// Small shared helpers (Node built-ins only).
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]);
const rid = (n = 8) => crypto.randomBytes(n).toString('hex');
const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');

// Atomic write: temp file in the same directory + fsync + rename.
function atomicWrite(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.' + rid(4) + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}
const writeJson = (f, o) => atomicWrite(f, JSON.stringify(o, null, 1));
// Returns fallback only when the file does not exist. A corrupt file throws (never silently reset).
function readJson(f, fallback) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
  return JSON.parse(t);
}
// Truncated IP for logs: IPv4 -> a.b.c.0 ; IPv6 -> first 3 groups.
function truncIp(ip) {
  ip = String(ip || '').replace(/^::ffff:/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return ip.split('.').slice(0, 3).join('.') + '.0';
  if (ip.includes(':')) return ip.split(':').slice(0, 3).join(':') + '::';
  return '';
}
const safeEq = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const readJsonl = (f, max = 1e6) => {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { return []; }
  const out = [];
  for (const l of t.split('\n')) { if (!l) continue; try { out.push(JSON.parse(l)); } catch (_) {} if (out.length >= max) break; }
  return out;
};
module.exports = { esc, rid, clip, sha256, atomicWrite, writeJson, readJson, readJsonl, truncIp, safeEq };

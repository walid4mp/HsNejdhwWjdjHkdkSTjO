'use strict';
// Append-only JSONL audit log: who / what / when / truncated ip + before/after summary.
const fs = require('fs'), path = require('path');
const { readJsonl, truncIp, clip } = require('./util');

const short = v => { if (v === undefined) return ''; const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > 90 ? s.slice(0, 87) + '…' : s; };
// Compare two JSON values and return a short list of changed paths: [{p, b, a}].
// Arrays of objects that carry an `id` (apps, buttons, news, banners) are compared item by item: an added item is
// reported as {p:'apps[id]', b:'', a:'+'}, a removed one as {b:'-', a:''}, a re-ordered list as {p:'apps (order)'}.
function diff(a, b, max = 12) {
  const out = [];
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const keyed = v => Array.isArray(v) && v.every(i => isObj(i) && typeof i.id === 'string');
  (function walk(x, y, p, d) {
    if (out.length >= max) return;
    if (JSON.stringify(x) === JSON.stringify(y)) return;
    if (d < 4 && isObj(x) && isObj(y)) { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], p ? p + '.' + k : k, d + 1); return; }
    if (d < 4 && Array.isArray(x) && Array.isArray(y) && keyed(x) && keyed(y)) {
      const ids = []; for (const i of [...x, ...y]) if (!ids.includes(i.id)) ids.push(i.id);
      const before = out.length;
      for (const id of ids) {
        const ix = x.find(i => i.id === id), iy = y.find(i => i.id === id), q = p + '[' + id + ']';
        if (out.length >= max) return;
        if (!ix) out.push({ p: q, b: '', a: '+' }); else if (!iy) out.push({ p: q, b: '-', a: '' }); else walk(ix, iy, q, d + 1);
      }
      if (out.length === before) out.push({ p: p + ' (order)', b: '', a: '' });
      return;
    }
    out.push({ p, b: short(x), a: short(y) });
  })(a, b, '', 0);
  return out;
}
class Audit {
  constructor(dataDir) { this.file = path.join(dataDir, 'audit.jsonl'); }
  log(who, action, target, changes, ip) {
    const e = { ts: Date.now(), uid: (who && who.id) || '', email: (who && who.email) || '', role: (who && who.role) || '', action, target: clip(String(target || ''), 120), ip: truncIp(ip), changes: Array.isArray(changes) ? changes.slice(0, 12) : [] };
    try { fs.appendFileSync(this.file, JSON.stringify(e) + '\n'); } catch (err) { console.error('audit write failed', err.message); }
    return e;
  }
  query({ actor, action, from, to, q, limit = 100, offset = 0 } = {}) {
    const all = readJsonl(this.file).reverse(); const qq = q ? String(q).toLowerCase() : '';
    const out = all.filter(e => (!actor || e.email === actor || e.uid === actor) && (!action || e.action === action || e.action.startsWith(action + '.')) && (!from || e.ts >= from) && (!to || e.ts <= to)
      && (!qq || (e.target + ' ' + e.action + ' ' + e.email + ' ' + JSON.stringify(e.changes)).toLowerCase().includes(qq)));
    return { total: out.length, items: out.slice(offset, offset + Math.min(limit, 500)) };
  }
  recent(n = 15, filter) { const a = readJsonl(this.file).reverse(); return (filter ? a.filter(filter) : a).slice(0, n); }
}
module.exports = { Audit, diff };

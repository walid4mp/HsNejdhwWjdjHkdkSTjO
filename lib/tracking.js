'use strict';
// First-party analytics: page views, sessions, countries, clicks, downloads, video viewers. No raw IP is stored.
const fs = require('fs'), path = require('path');
let geo = null; try { geo = require('geoip-lite'); } catch (e) { /* optional */ }
const { readJsonl, clip } = require('./util');
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|curl|wget|python-requests/i;

class Tracker {
  constructor(dataDir) { this.file = path.join(dataDir, 'events.jsonl'); this.cache = null; }
  isBot(ua) { return BOT.test(ua || ''); }
  // ip is used only to look up country/city and is never written.
  log(e, ip, headers) {
    const g = (geo && ip && geo.lookup(ip)) || {};
    e.ts = Date.now(); e.cc = g.country || String(headers['cf-ipcountry'] || '').slice(0, 2).toUpperCase() || ''; e.ct = g.city || '';
    fs.appendFile(this.file, JSON.stringify(e) + '\n', () => {}); this.cache = null;
  }
  fromBeacon(body, ua, ip, headers) {
    let b; try { b = JSON.parse(body); } catch (_) { return false; }
    if (!b || !/^(pv|clk|vid)$/.test(b.t)) return false;
    let h = ''; try { h = new URL(b.r).host; } catch (_) {}
    this.log({ t: b.t, v: clip(b.v, 40), s: clip(b.s, 40), k: clip(b.k, 12), p: clip(b.p, 150), r: h.slice(0, 80), h: clip(b.h, 150), n: clip(b.n, 40), x: clip(b.x, 150), c: Math.max(0, +b.c || 0), d: Math.max(0, +b.d || 0), m: /mobi|android|iphone|ipad/i.test(ua || '') ? 'm' : 'd' }, ip, headers);
    return true;
  }
  stats(days, host) {
    const key = days + '|' + host; if (this.cache && this.cache.key === key && Date.now() - this.cache.t < 10000) return this.cache.v;
    const since = days ? Date.now() - days * 864e5 : 0; const E = readJsonl(this.file).filter(e => e.ts >= since);
    const V = new Set, S = new Set, U = {}, last = {}, g = {}, dur = {}, who = {}, R = { pages: {}, entry: {}, flow: {}, countries: {}, cities: {}, refs: {}, devices: {}, clicks: {}, days: {}, dl: {}, videos: {}, pv: 0, clkTotal: 0, dlTotal: 0 };
    const inc = (o, k) => o[k] = (o[k] || 0) + 1, uc = (n, k, v) => ((U[n] = U[n] || {})[k] = U[n][k] || new Set).add(v);
    for (const e of E) {
      if (e.v) V.add(e.v); if (e.s) S.add(e.s); if (e.v && !who[e.v]) who[e.v] = { cc: e.cc, ct: e.ct };
      if (e.t === 'pv') {
        R.pv++; inc(R.pages, e.p); inc(R.days, new Date(e.ts).toISOString().slice(0, 10)); uc('countries', e.cc || '؟', e.v); if (e.ct) uc('cities', e.ct, e.v); uc('devices', e.m === 'm' ? 'جوال' : 'كمبيوتر', e.v);
        if (!last[e.s]) { inc(R.entry, e.p); inc(R.refs, e.r && e.r !== host ? e.r : 'مباشر / بدون مصدر'); } else if (last[e.s] !== e.p) inc(R.flow, 'من ' + last[e.s] + ' إلى ' + e.p);
        last[e.s] = e.p;
      } else if (e.t === 'clk') { R.clkTotal++; inc(R.clicks, (e.n ? e.n + ' ← ' : '') + e.h); }
      else if (e.t === 'dl') { R.dlTotal++; (R.dl[e.x] = R.dl[e.x] || { n: 0, u: 0 }).n++; uc('dl', e.x, e.v || ('x' + e.ts)); }
      else if (e.t === 'vid' && e.x) { const k = [e.x, e.v, e.s, e.k].join('|'); g[k] = Math.max(g[k] || 0, e.c); dur[e.x] = Math.max(dur[e.x] || 0, e.d); }
    }
    for (const n of ['countries', 'cities', 'devices']) for (const k in U[n] || {}) R[n][k] = U[n][k].size;
    for (const k in R.dl) R.dl[k].u = (U.dl[k] || new Set).size;
    const per = {}; for (const k in g) { const [x, v] = k.split('|'); if (g[k] < 1) continue; (per[x] = per[x] || {})[v] = (per[x][v] || 0) + g[k]; }
    const vv = new Set;
    for (const x in per) { const a = Object.entries(per[x]).map(([v, sec]) => ({ v, sec, cc: (who[v] || {}).cc, ct: (who[v] || {}).ct })).sort((a, b) => b.sec - a.sec), t = a.reduce((s, p) => s + p.sec, 0); a.forEach(p => vv.add(p.v)); R.videos[x] = { viewers: a.length, total: t, avg: t / a.length, dur: dur[x] || 0, per: a.slice(0, 50) }; }
    const out = Object.assign(R, { visitors: V.size, sessions: S.size, vidViewers: vv.size });
    this.cache = { key, t: Date.now(), v: out }; return out;
  }
}
module.exports = { Tracker };

'use strict';
/**
 * First-party, cookieless analytics.
 *
 *  · No cookies or storage on the visitor's device, no persistent identifier, no raw IP address and no user-agent string is stored.
 *  · A visitor is counted with a hash of (daily random salt + IP + user agent). The salt is replaced every day and the old one is
 *    deleted, so the same person cannot be linked across days and the hash cannot be reversed to an IP.
 *  · Only coarse labels are kept: country (when the host or GeoIP gives one), browser family, OS family, device class, language.
 *  · Events are appended to DATA_DIR/events.jsonl and pruned after ANALYTICS_RETENTION_DAYS (default 400).
 *  · Any error here is swallowed by the caller: analytics can never break a page.
 */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
let geo = null; try { geo = require('geoip-lite'); } catch (e) { /* optional dependency */ }
const { readJsonl, clip, readJson, writeJson } = require('./util');
const { parseUA, isBot } = require('./ua');

const DAY = 864e5, SESSION_GAP = 30 * 60e3;
const TYPES = /^(pv|clk|vid|search|ev|world|vit)$/;
const VITALS = { lcp: [2500, 4000], inp: [200, 500], cls: [0.1, 0.25], ttfb: [800, 1800] };
const dayKey = ts => new Date(ts).toISOString().slice(0, 10);
const num = (v, max) => { const n = +v; return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };

class Tracker {
  constructor(dataDir, { retentionDays = 400 } = {}) {
    this.file = path.join(dataDir, 'events.jsonl'); this.saltFile = path.join(dataDir, 'analytics-salt.json');
    this.retention = Math.max(30, +retentionDays || 400); this.salt = readJson(this.saltFile, null); this.last = new Map();
    this.cache = null; this.ev = null; this.prunedDay = '';
  }
  isBot(ua) { return isBot(ua); }
  _salt(ts) {
    const d = dayKey(ts);
    if (!this.salt || this.salt.day !== d) {             // rotate: the previous salt is overwritten, i.e. destroyed
      this.salt = { day: d, salt: crypto.randomBytes(32).toString('hex') };
      try { writeJson(this.saltFile, this.salt); } catch (e) { /* memory only */ }
      this.last.clear();
    }
    return this.salt.salt;
  }
  /** Anonymous visitor + session ids, computed on the server only. */
  ids(ip, ua, ts = Date.now()) {
    const v = crypto.createHash('sha256').update(this._salt(ts) + '|' + ip + '|' + ua).digest('hex').slice(0, 16);
    let r = this.last.get(v); if (!r || ts - r.t > SESSION_GAP) r = { t: ts, n: r ? r.n + 1 : 1 }; r.t = ts; this.last.set(v, r);
    if (this.last.size > 50000) this.last.clear();
    return { v, s: v + '.' + r.n };
  }
  country(ip, headers) {
    const h = String((headers || {})['cf-ipcountry'] || (headers || {})['x-vercel-ip-country'] || '').slice(0, 2).toUpperCase();
    if (/^[A-Z]{2}$/.test(h) && h !== 'XX' && h !== 'T1') return h;
    const g = geo && ip ? geo.lookup(ip) : null; return (g && g.country) || '';
  }
  _append(e) { fs.appendFile(this.file, JSON.stringify(e) + '\n', () => {}); this.cache = null; this.ev = null; this._maybePrune(e.ts); }
  /** ip is used in memory only (visitor hash, country lookup) and is never written. */
  record(e, ip, ua, headers) {
    const ts = Date.now(), id = this.ids(ip, ua, ts), u = parseUA(ua);
    this._append(Object.assign({ ts, v: id.v, s: id.s, cc: this.country(ip, headers), m: u.d, b: u.b, o: u.o }, e));
  }
  fromBeacon(body, ua, ip, headers) {
    let b; try { b = JSON.parse(body); } catch (_) { return false; }
    if (!b || typeof b !== 'object' || !TYPES.test(b.t)) return false;
    let ref = ''; try { const r = new URL(b.r); ref = (r.host + r.pathname).replace(/\/$/, ''); } catch (_) { /* direct */ }
    const e = { t: b.t, k: clip(b.k, 12), p: clip(b.p, 150), l: /^(ar|en|fr)$/.test(b.l) ? b.l : '' };
    if (b.t === 'pv') Object.assign(e, { r: ref.slice(0, 120), u: clip(b.u, 40).toLowerCase(), w: num(b.w, 10000) });
    if (b.t === 'clk') Object.assign(e, { h: clip(b.h, 150), n: clip(b.n, 40), a: clip(b.a, 40), st: /^(play|apk)$/.test(b.s) ? b.s : '' });
    if (b.t === 'vid') Object.assign(e, { x: clip(b.x, 150), c: num(b.c, 86400), d: num(b.d, 86400) });
    if (b.t === 'search') Object.assign(e, { q: clip(b.q, 40).toLowerCase(), c: num(b.c, 999) });
    if (b.t === 'ev' || b.t === 'world') Object.assign(e, { n: clip(b.n, 40), a: clip(b.a, 40) });
    if (b.t === 'vit') { const m = b.m || {}; Object.assign(e, { lcp: num(m.lcp, 60000), cls: num(m.cls, 10), inp: num(m.inp, 60000), ttfb: num(m.ttfb, 60000) }); }
    this.record(e, ip, ua, headers); return true;
  }
  download(slug, ip, ua, headers, referer) { this.record({ t: 'dl', x: clip(slug, 60), p: clip(referer, 150) }, ip, ua, headers); }

  _events() {
    let st = null; try { st = fs.statSync(this.file); } catch (e) { return []; }
    const key = st.size + '|' + st.mtimeMs; if (this.ev && this.ev.key === key) return this.ev.list;
    const list = readJsonl(this.file); this.ev = { key, list }; return list;
  }
  _maybePrune(ts) {
    const d = dayKey(ts); if (this.prunedDay === d) return; this.prunedDay = d;
    setImmediate(() => { try { this.prune(); } catch (e) { /* ignore */ } });
  }
  prune(now = Date.now()) {
    const keep = now - this.retention * DAY, all = readJsonl(this.file), kept = all.filter(e => e.ts >= keep);
    if (kept.length === all.length) return 0;
    const tmp = this.file + '.tmp'; fs.writeFileSync(tmp, kept.map(e => JSON.stringify(e)).join('\n') + (kept.length ? '\n' : '')); fs.renameSync(tmp, this.file);
    this.ev = null; this.cache = null; return all.length - kept.length;
  }

  /** Aggregate one period. Shape is backward compatible with the v3 panel (pages, refs, countries, devices, days, dl, videos…). */
  _agg(E, host, from, to) {
    const V = new Set, S = new Set, U = {}, last = {}, g = {}, dur = {}, vit = { lcp: [], inp: [], cls: [], ttfb: [] };
    const R = { pages: {}, entry: {}, flow: {}, countries: {}, cities: {}, refs: {}, sources: {}, devices: {}, browsers: {}, os: {}, langs: {}, clicks: {}, stores: {}, apps: {}, searches: {}, events: {}, worlds: {}, days: {}, dl: {}, videos: {}, pv: 0, clkTotal: 0, dlTotal: 0, searchTotal: 0 };
    const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; }, uc = (n, k, v) => ((U[n] = U[n] || {})[k] = U[n][k] || new Set).add(v);
    const DEV = { m: 'mobile', t: 'tablet', d: 'desktop' };
    for (let d = from ? new Date(dayKey(from)).getTime() : null; d !== null && d <= to; d += DAY) R.days[dayKey(d)] = 0;
    for (const e of E) {
      if (e.v) V.add(e.v); if (e.s) S.add(e.s);
      if (e.t === 'pv') {
        R.pv++; inc(R.pages, e.p || '/'); inc(R.days, dayKey(e.ts));
        uc('countries', e.cc || '??', e.v); uc('devices', DEV[e.m] || 'desktop', e.v); if (e.b) uc('browsers', e.b, e.v); if (e.o) uc('os', e.o, e.v); if (e.l) uc('langs', e.l, e.v);
        if (!last[e.s]) { inc(R.entry, e.p); const rh = e.r ? e.r.split('/')[0] : ''; inc(R.refs, rh && rh !== host ? rh : 'direct'); if (e.u) inc(R.sources, e.u); }
        else if (last[e.s] !== e.p) inc(R.flow, last[e.s] + ' → ' + e.p);
        last[e.s] = e.p;
      } else if (e.t === 'clk') { R.clkTotal++; inc(R.clicks, (e.n ? e.n + ' ← ' : '') + e.h); if (e.st) inc(R.stores, (e.a || '?') + ':' + e.st); if (e.a) inc(R.apps, e.a); }
      else if (e.t === 'dl') { R.dlTotal++; (R.dl[e.x] = R.dl[e.x] || { n: 0, u: 0 }).n++; uc('dl', e.x, e.v || ('x' + e.ts)); }
      else if (e.t === 'search') { R.searchTotal++; if (e.q) inc(R.searches, e.q); }
      else if (e.t === 'ev') inc(R.events, e.n || '?');
      else if (e.t === 'world') inc(R.worlds, e.a || '?');
      else if (e.t === 'vit') for (const k in vit) if (e[k] > 0 || (k === 'cls' && e.lcp > 0)) vit[k].push(e[k]);
      else if (e.t === 'vid' && e.x) { const k = [e.x, e.v, e.s, e.k].join('|'); g[k] = Math.max(g[k] || 0, e.c); dur[e.x] = Math.max(dur[e.x] || 0, e.d); }
    }
    for (const n of ['countries', 'devices', 'browsers', 'os', 'langs']) for (const k in U[n] || {}) R[n][k] = U[n][k].size;
    for (const k in R.dl) R.dl[k].u = ((U.dl || {})[k] || new Set).size;
    const per = {}; for (const k in g) { const [x, v] = k.split('|'); if (g[k] < 1) continue; (per[x] = per[x] || {})[v] = (per[x][v] || 0) + g[k]; }
    const vv = new Set;
    for (const x in per) { const a = Object.entries(per[x]).map(([v, sec]) => ({ v, sec })).sort((a, b) => b.sec - a.sec), t = a.reduce((s, p) => s + p.sec, 0); a.forEach(p => vv.add(p.v)); R.videos[x] = { viewers: a.length, total: t, avg: t / a.length, dur: dur[x] || 0, per: a.slice(0, 50) }; }
    const p75 = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(s.length * 0.75) - 1)]; };
    R.vitals = {}; for (const k in vit) { const v = p75(vit[k]); R.vitals[k] = { p75: v, n: vit[k].length, rating: v === null ? null : v <= VITALS[k][0] ? 'good' : v <= VITALS[k][1] ? 'ni' : 'poor' }; }
    return Object.assign(R, { visitors: V.size, sessions: S.size, vidViewers: vv.size });
  }
  /**
   * stats(days, host) — v3 signature (last N days, 0 = all time), or stats({ from, to, host, compare }) with timestamps.
   * With compare, the previous period of the same length is aggregated too, and simple alerts are derived.
   */
  stats(a, hostArg) {
    const o = typeof a === 'object' && a ? a : { days: a, host: hostArg };
    const now = Date.now(), to = o.to ? Math.min(+o.to, now) : now, from = o.from ? +o.from : (o.days ? now - o.days * DAY : 0), host = o.host || '';
    const key = [from, Math.floor(to / 10000), host, !!o.compare].join('|');
    if (this.cache && this.cache.key === key && now - this.cache.t < 10000) return this.cache.v;
    const all = this._events();
    const out = this._agg(all.filter(e => e.ts >= from && e.ts <= to), host, from || null, to);
    out.range = { from, to };
    out.realtime = new Set(all.filter(e => e.ts >= now - 5 * 60e3).map(e => e.v)).size;
    if (o.compare && from) {
      const len = to - from, pf = from - len, p = this._agg(all.filter(e => e.ts >= pf && e.ts < from), host, null, from);
      out.previous = { from: pf, to: from, visitors: p.visitors, sessions: p.sessions, pv: p.pv, dlTotal: p.dlTotal, clkTotal: p.clkTotal, searchTotal: p.searchTotal };
      out.alerts = alerts(out, out.previous);
    }
    this.cache = { key, t: now, v: out }; return out;
  }
  /** CSV (UTF-8 with BOM so spreadsheet apps open Arabic correctly): one daily table, then ranked sections. */
  csv(o) {
    const s = this.stats(Object.assign({}, o, { compare: false })), q = v => { v = String(v == null ? '' : v); return /[",\n;]/.test(v) || /^[=+\-@]/.test(v) ? '"' + v.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""') + '"' : v; };
    const rows = [['WHSTO analytics', new Date(s.range.from || 0).toISOString(), new Date(s.range.to).toISOString()], [], ['date', 'pageviews']];
    for (const d of Object.keys(s.days).sort()) rows.push([d, s.days[d]]);
    rows.push([], ['total', 'value'], ['visitors', s.visitors], ['sessions', s.sessions], ['pageviews', s.pv], ['downloads', s.dlTotal], ['clicks', s.clkTotal], ['searches', s.searchTotal]);
    for (const [title, obj] of [['page', s.pages], ['referrer', s.refs], ['source (utm)', s.sources], ['country', s.countries], ['device', s.devices], ['browser', s.browsers], ['os', s.os], ['language', s.langs], ['click', s.clicks], ['search', s.searches], ['event', s.events], ['app world', s.worlds]]) {
      const e = Object.entries(obj || {}).sort((a, b) => b[1] - a[1]); if (!e.length) continue; rows.push([], [title, 'count']); for (const r of e) rows.push(r);
    }
    rows.push([], ['vital', 'p75', 'samples', 'rating']); for (const k in s.vitals) rows.push([k, s.vitals[k].p75, s.vitals[k].n, s.vitals[k].rating]);
    return '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
  }
}
function alerts(cur, prev) {
  const out = [];
  const pct = (a, b) => (b ? Math.round((a - b) / b * 100) : null);
  const dv = pct(cur.visitors, prev.visitors);
  if (prev.visitors >= 20 && dv !== null && dv <= -50) out.push({ level: 'warn', code: 'traffic-drop', n: dv });
  if (prev.visitors >= 20 && dv !== null && dv >= 200) out.push({ level: 'info', code: 'traffic-spike', n: dv });
  for (const k in cur.vitals) if (cur.vitals[k].rating === 'poor' && cur.vitals[k].n >= 10) out.push({ level: 'warn', code: 'vital-poor', k, n: cur.vitals[k].p75 });
  if (!cur.pv) out.push({ level: 'info', code: 'no-data' });
  return out;
}
module.exports = { Tracker, VITALS };

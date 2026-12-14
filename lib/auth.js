'use strict';
// Server-side sessions (random id, only its hash is stored), login throttling and a generic rate limiter.
const crypto = require('crypto'), path = require('path');
const { readJson, writeJson, sha256, truncIp } = require('./util');

class Sessions {
  constructor(dataDir, { idleMs = 2 * 3600e3, maxMs = 7 * 86400e3 } = {}) {
    this.file = path.join(dataDir, 'sessions.json'); this.idleMs = idleMs; this.maxMs = maxMs; this.t = null;
    this.m = new Map(Object.entries(readJson(this.file, {}))); this.prune(); }
  prune() { const n = Date.now(); for (const [k, s] of this.m) if (s.created + this.maxMs < n || s.last + this.idleMs < n) this.m.delete(k); }
  flush() { clearTimeout(this.t); this.t = null; writeJson(this.file, Object.fromEntries(this.m)); }
  _lazy() { if (!this.t) { this.t = setTimeout(() => this.flush(), 5000); this.t.unref && this.t.unref(); } }
  create(uid, ip, ua) { const id = crypto.randomBytes(32).toString('base64url'); const n = Date.now(); this.m.set(sha256(id), { uid, created: n, last: n, ip: truncIp(ip), ua: String(ua || '').slice(0, 160) }); this.flush(); return id; }
  get(id) {
    if (!id || id.length < 20 || id.length > 100) return null;
    const k = sha256(id), s = this.m.get(k); if (!s) return null; const n = Date.now();
    if (s.created + this.maxMs < n || s.last + this.idleMs < n) { this.m.delete(k); this.flush(); return null; }
    if (n - s.last > 30000) { s.last = n; this._lazy(); }
    return s;
  }
  destroy(id) { if (this.m.delete(sha256(id || ''))) this.flush(); }
  destroyUser(uid, exceptId) { const ex = exceptId ? sha256(exceptId) : null; let c = 0; for (const [k, s] of this.m) if (s.uid === uid && k !== ex) { this.m.delete(k); c++; } if (c) this.flush(); return c; }
  countUser(uid) { let c = 0; for (const s of this.m.values()) if (s.uid === uid) c++; return c; }
  // Device list for "my sessions": the public handle is a prefix of the stored HASH, so it can never be turned back into a cookie.
  listUser(uid, currentId) { this.prune(); const cur = currentId ? sha256(currentId) : ''; const out = []; for (const [k, s] of this.m) if (s.uid === uid) out.push({ id: k.slice(0, 16), created: s.created, last: s.last, ip: s.ip, ua: s.ua, current: k === cur }); return out.sort((a, b) => b.last - a.last); }
  destroyHandle(uid, handle) { if (!/^[a-f0-9]{16}$/.test(String(handle || ''))) return false; for (const [k, s] of this.m) if (s.uid === uid && k.startsWith(handle)) { this.m.delete(k); this.flush(); return true; } return false; }
}

class LoginThrottle {
  constructor({ max = 5, windowMs = 15 * 60e3, lockMs = 15 * 60e3, maxEmail = 20 } = {}) { this.max = max; this.win = windowMs; this.lock = lockMs; this.maxEmail = maxEmail; this.a = new Map(); this.e = new Map(); }
  _g(m, k) { const n = Date.now(); let r = m.get(k); if (!r || (!r.until && n - r.t > this.win) || (r.until && r.until < n)) { r = { n: 0, t: n, until: 0 }; m.set(k, r); } if (m.size > 20000) m.clear(); return r; }
  check(ip, email) { const n = Date.now(); const a = this._g(this.a, ip + '|' + email), e = this._g(this.e, email); const until = Math.max(a.until, e.until); return until > n ? { locked: true, retryAfter: Math.ceil((until - n) / 1000) } : { locked: false }; }
  fail(ip, email) { const a = this._g(this.a, ip + '|' + email), e = this._g(this.e, email); a.n++; e.n++; if (a.n >= this.max) a.until = Date.now() + this.lock; if (e.n >= this.maxEmail) e.until = Date.now() + this.lock; }
  ok(ip, email) { this.a.delete(ip + '|' + email); }
}
class RateLimiter {
  constructor() { this.h = new Map(); }
  hit(key, max, win) { const n = Date.now(); let r = this.h.get(key); if (!r || n - r.t > win) r = { n: 0, t: n }; r.n++; this.h.set(key, r); if (this.h.size > 20000) this.h.clear(); return r.n <= max; }
}
module.exports = { Sessions, LoginThrottle, RateLimiter };

'use strict';
// Two-factor authentication: RFC 6238 TOTP (SHA-1, 6 digits, 30 s — what every authenticator app speaks), one-time recovery codes,
// and an AES-256-GCM box so TOTP secrets are never stored in clear text (key derived from the server secret, never from the data).
const crypto = require('crypto');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32encode(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function b32decode(str) {
  const s = String(str || '').toUpperCase().replace(/[\s=-]/g, ''); let bits = 0, val = 0; const out = [];
  for (const ch of s) { const i = B32.indexOf(ch); if (i < 0) throw new Error('bad base32'); val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function hotp(key, counter, digits = 6) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(c).digest(); const o = h[h.length - 1] & 15;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digits).padStart(digits, '0');
}
const step = (t = Date.now()) => Math.floor(t / 30000);
/** Returns the matching time step (to block replays) or -1. Accepts ±1 step of clock drift. */
function verify(secretB32, code, { now = Date.now(), lastStep = -1, window = 1 } = {}) {
  const c = String(code || '').replace(/\s/g, ''); if (!/^\d{6}$/.test(c)) return -1;
  let key; try { key = b32decode(secretB32); } catch (e) { return -1; }
  const s = step(now);
  for (let d = -window; d <= window; d++) {
    const st = s + d; if (st <= lastStep) continue;
    if (crypto.timingSafeEqual(Buffer.from(hotp(key, st)), Buffer.from(c))) return st;
  }
  return -1;
}
const newSecret = () => b32encode(crypto.randomBytes(20));
const otpauthUri = (secret, account, issuer = 'WHSTO Admin') => 'otpauth://totp/' + encodeURIComponent(issuer + ':' + account) + '?secret=' + secret + '&issuer=' + encodeURIComponent(issuer) + '&algorithm=SHA1&digits=6&period=30';

// Recovery codes: 10 × "xxxx-xxxx" (≈ 40 bits each), shown once, stored as SHA-256 hashes, each usable once.
const recoveryCodes = (n = 10) => Array.from({ length: n }, () => { const s = crypto.randomBytes(5).toString('hex'); return s.slice(0, 5) + '-' + s.slice(5); });
const hashCode = c => crypto.createHash('sha256').update('whsto-rc|' + String(c || '').trim().toLowerCase()).digest('hex');

function box(serverSecret) {
  const key = crypto.createHash('sha256').update('whsto-totp-box|' + serverSecret).digest();
  return {
    seal(plain) { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', key, iv); const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]); return 'v1.' + Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64url'); },
    open(sealed) { const b = Buffer.from(String(sealed || '').replace(/^v1\./, ''), 'base64url'); const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); }
  };
}
module.exports = { b32encode, b32decode, hotp, verify, step, newSecret, otpauthUri, recoveryCodes, hashCode, box };

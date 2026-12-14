'use strict';
// Admin users stored in DATA_DIR/users.json: per-user random salt, scrypt, timing-safe compare, role rules.
const crypto = require('crypto'), path = require('path');
const { writeJson, readJson, rid, clip } = require('./util');

// Least-privilege roles, highest first. Website administration is completely separate from the accounts of the WHSTO apps:
// these users live only in DATA_DIR/users.json of the Portal API and grant nothing anywhere else.
const ROLES = ['super_admin', 'admin', 'editor', 'analyst', 'viewer'];
const LEGACY_ROLES = { owner: 'super_admin', moderator: 'viewer' };            // roles of v3 data, migrated on load
const PERMS = {
  super_admin: ['*'],                                                         // + backup export, security settings of others, every future permission
  admin: ['content:read', 'content:write', 'content:publish', 'versions:restore', 'media:write', 'stats:read', 'stats:export', 'messages:read', 'messages:mark', 'messages:delete', 'audit:read', 'users:manage', 'deploy:run'],
  editor: ['content:read', 'content:write', 'content:publish', 'media:write', 'stats:read'],
  analyst: ['content:read', 'stats:read', 'stats:export'],
  viewer: ['content:read', 'stats:read']
};
const can = (role, perm) => { const p = PERMS[role] || []; return p.includes('*') || p.includes(perm); };
const rank = role => { const i = ROLES.indexOf(role); return i < 0 ? -1 : ROLES.length - i; };   // super_admin 5 … viewer 1
// An actor may act on another account / hand out a role only strictly below its own rank; a super admin may manage everyone but itself.
const outranks = (actorRole, targetRole) => actorRole === 'super_admin' || rank(actorRole) > rank(targetRole);
class UserError extends Error { constructor(m, status = 400, code = 'bad') { super(m); this.status = status; this.code = code; } }
const kdf = (pw, salt) => new Promise((res, rej) => crypto.scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))));
const pub = u => ({ id: u.id, email: u.email, name: u.name, role: u.role, disabled: !!u.disabled, createdAt: u.createdAt, lastLogin: u.lastLogin || null, twofa: !!(u.totp && u.totp.on) });
function checkPassword(pw, email) {
  if (typeof pw !== 'string' || pw.length < 10) throw new UserError('كلمة المرور يجب ألا تقل عن 10 أحرف');
  if (pw.length > 200) throw new UserError('كلمة المرور طويلة جدًا');
  if (email && pw.toLowerCase() === String(email).toLowerCase()) throw new UserError('كلمة المرور لا يجوز أن تطابق البريد');
}
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

class Users {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'users.json'); this.d = readJson(this.file, { users: [] }); this.dummy = null;
    let moved = 0; for (const u of this.d.users) if (LEGACY_ROLES[u.role]) { u.role = LEGACY_ROLES[u.role]; moved++; }
    if (moved) this.save();
  }
  save() { writeJson(this.file, this.d); }
  count() { return this.d.users.length; }
  list() { return this.d.users.map(pub); }
  byId(id) { return this.d.users.find(u => u.id === id) || null; }
  byEmail(e) { e = String(e || '').trim().toLowerCase(); return this.d.users.find(u => u.email === e) || null; }
  activeOwners() { return this.d.users.filter(u => u.role === 'super_admin' && !u.disabled); }
  async _hash(pw) { const salt = crypto.randomBytes(16); const key = await kdf(pw, salt); return { salt: salt.toString('hex'), hash: key.toString('hex') }; }
  async create({ email, name, role, password }, { skipPolicy = false } = {}) {
    email = clip(email, 120).trim().toLowerCase();
    if (!EMAIL.test(email)) throw new UserError('بريد إلكتروني غير صالح');
    if (!ROLES.includes(role)) throw new UserError('دور غير صالح');
    if (this.byEmail(email)) throw new UserError('هذا البريد مسجّل مسبقًا', 409, 'exists');
    if (!skipPolicy) checkPassword(password, email); else if (!password) throw new UserError('كلمة المرور مطلوبة');
    const u = { id: 'u-' + rid(6), email, name: clip(name, 60).trim() || email.split('@')[0], role, disabled: false, ...(await this._hash(password)), kdf: 'scrypt-16384-8-1', createdAt: Date.now(), lastLogin: null, notifSeen: 0 };
    this.d.users.push(u); this.save(); return u;
  }
  // Returns the user only when credentials are right and the account is active. Always does one scrypt.
  async verify(email, password) {
    const u = this.byEmail(email);
    if (!this.dummy) this.dummy = { salt: crypto.randomBytes(16), hash: Buffer.alloc(64) };
    const salt = u ? Buffer.from(u.salt, 'hex') : this.dummy.salt;
    const key = await kdf(String(password || '').slice(0, 200), salt);
    const want = u ? Buffer.from(u.hash, 'hex') : this.dummy.hash;
    const ok = crypto.timingSafeEqual(key, want) && !!u && !u.disabled;
    return ok ? u : null;
  }
  touchLogin(u) { u.lastLogin = Date.now(); this.save(); }
  _guardLastOwner(u, afterRole, afterDisabled) {
    if (u.role === 'super_admin' && !u.disabled && (afterRole !== 'super_admin' || afterDisabled) && this.activeOwners().length <= 1) throw new UserError('لا يمكن تعطيل أو تخفيض آخر مدير أعلى (Super Admin) في النظام', 409, 'last-owner');
  }
  update(id, { role, disabled, name }) {
    const u = this.byId(id); if (!u) throw new UserError('المستخدم غير موجود', 404, 'notfound');
    const r = role === undefined ? u.role : role, d = disabled === undefined ? !!u.disabled : !!disabled;
    if (!ROLES.includes(r)) throw new UserError('دور غير صالح');
    this._guardLastOwner(u, r, d);
    const before = pub(u); u.role = r; u.disabled = d; if (name !== undefined) u.name = clip(name, 60).trim() || u.name; this.save();
    return { before, after: pub(u), user: u };
  }
  async resetPassword(id, password) {
    const u = this.byId(id); if (!u) throw new UserError('المستخدم غير موجود', 404, 'notfound');
    checkPassword(password, u.email); Object.assign(u, await this._hash(password)); u.pwChangedAt = Date.now(); this.save(); return u;
  }
  async changePassword(id, oldPw, newPw) {
    const u = this.byId(id); if (!u) throw new UserError('المستخدم غير موجود', 404, 'notfound');
    if (!(await this.verify(u.email, oldPw))) throw new UserError('كلمة المرور الحالية غير صحيحة', 403, 'bad-password');
    return this.resetPassword(id, newPw);
  }
  // First owner from env, only when no users exist. Password only ever comes from the environment.
  // `fallbackEmail` (the public contact e-mail) is used only for old deployments that had ADMIN_PASSWORD and no ADMIN_EMAIL.
  async bootstrap(env, log = console, fallbackEmail = '') {
    if (this.count() > 0) return false;
    const email = String(env.ADMIN_EMAIL || fallbackEmail || '').trim();
    if (!env.ADMIN_PASSWORD || !email) { log.warn('[whsto] no admin users yet: set ADMIN_PASSWORD (and ADMIN_EMAIL) on the server to create the first Super Admin'); return false; }
    await this.create({ email, name: 'Super Admin', role: 'super_admin', password: env.ADMIN_PASSWORD }, { skipPolicy: true });
    if (env.ADMIN_PASSWORD.length < 10) log.warn('[whsto] ADMIN_PASSWORD is shorter than 10 characters: change it from the admin panel');
    if (!env.ADMIN_EMAIL) log.warn('[whsto] ADMIN_EMAIL not set: the owner login e-mail is the site contact e-mail (' + email + '). Set ADMIN_EMAIL to choose another one.');
    log.log('[whsto] first Super Admin created from environment: ' + email); return true;
  }
  // One-shot password reset for a forgotten owner password: set ADMIN_EMAIL + ADMIN_PASSWORD + ADMIN_RESET_TOKEN=<any new value>.
  // The same token is never applied twice, so leaving the variables in place cannot undo a password changed later in the panel.
  async applyEnvReset(env, log = console) {
    const tok = String(env.ADMIN_RESET_TOKEN || '').trim(); if (!tok || !env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) return false;
    if (this.d.resetApplied === tok) return false;
    const u = this.byEmail(env.ADMIN_EMAIL);
    if (!u) { log.warn('[whsto] ADMIN_RESET_TOKEN is set but no admin has the e-mail ' + env.ADMIN_EMAIL); return false; }
    Object.assign(u, await this._hash(env.ADMIN_PASSWORD)); u.pwChangedAt = Date.now(); u.disabled = false; if (String(env.ADMIN_RESET_2FA || '') === '1') { u.totp = null; u.totpPending = null; } this.d.resetApplied = tok; this.save();
    log.log('[whsto] owner password reset from environment (token applied once): ' + u.email); return u;
  }
}
module.exports = { Users, UserError, ROLES, LEGACY_ROLES, PERMS, can, rank, outranks, pub, checkPassword };

'use strict';
// All /api/admin/* routes. Every route declares the permission it needs; app.js enforces auth + role + CSRF
// BEFORE any handler runs (deny by default).
const fs = require('fs'), path = require('path');
const { clip, rid } = require('./util');
const { HttpError } = require('./http');
const M = require('./model');
const crypto = require('crypto');
const { can, pub, UserError, ROLES, PERMS, outranks } = require('./users');
const TOTP = require('./totp');
const { parseUA } = require('./ua');
const { diff } = require('./audit');
const uploads = require('./uploads');
const { appBase } = require('./render');
const { clone } = require('./store');
const { stripTags } = require('./html');

const ALL_PERMS = ['content:read', 'content:write', 'content:publish', 'versions:restore', 'media:write', 'stats:read', 'stats:export', 'messages:read', 'messages:mark', 'messages:delete', 'audit:read', 'users:manage', 'deploy:run', 'backup:export', 'storage:test'];
// backup:export and storage:test exist only in the super admin's wildcard, so they are super-admin-only by construction
const allowed = (role, perm) => can(role, perm);
const CONTENT_ACT = /^(app|button|site|slots|meta|news|banner|doc|publish|discard|restore|upload)/, MSG_ACT = /^message/;
const stripMeta = c => { const x = clone(c); delete x._meta; return x; };

function buildRoutes(S) {
  const R = [];
  const route = (method, pattern, perm, fn, opts = {}) => {
    const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (m, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    R.push(Object.assign({ method, pattern, perm, fn, re, keys }, opts));
  };
  const audit = (c, action, target, changes) => S.audit.log(c.user, action, target, changes, c.ip);
  const by = c => c.user.email;
  const D = () => S.store.draft();
  const findApp = (d, id) => { const a = d.apps.find(x => x.id === id); if (!a) throw new HttpError(404, 'التطبيق غير موجود'); return a; };
  const appState = (a, pubApps) => { const p = pubApps.find(x => x.id === a.id); return !p ? 'new' : M.stable(p) === M.stable(a) ? 'same' : 'changed'; };
  const userErr = e => { if (e instanceof UserError) throw new HttpError(e.status, e.message, { code: e.code }); throw e; };
  const slotPrefix = k => k.split('.')[0];

  // ---------------- 2FA helpers ----------------
  const tickets = new Map();                                  // password OK, waiting for the second factor: ticket -> {uid, exp, tries, ip}
  const newTicket = (u, ip) => { const t = crypto.randomBytes(24).toString('base64url'); tickets.set(t, { uid: u.id, exp: Date.now() + 5 * 60e3, tries: 0, ip }); if (tickets.size > 5000) for (const [k, v] of tickets) if (v.exp < Date.now()) tickets.delete(k); return t; };
  /** Checks a TOTP code (replay-safe) or a one-time recovery code. Returns 'totp' | 'recovery' | null. */
  const checkSecondFactor = (u, code) => {
    if (!u.totp || !u.totp.on) return null;
    const c = String(code || '').trim();
    if (/^\d{6}$/.test(c.replace(/\s/g, ''))) {
      let secret; try { secret = S.box.open(u.totp.s); } catch (e) { return null; }
      const st = TOTP.verify(secret, c, { lastStep: u.totp.last || -1 }); if (st < 0) return null;
      u.totp.last = st; S.users.save(); return 'totp';
    }
    const h = TOTP.hashCode(c), i = (u.totp.rc || []).indexOf(h); if (i < 0) return null;
    u.totp.rc.splice(i, 1); S.users.save(); return 'recovery';
  };
  const deviceKey = ua => { const p = parseUA(ua); return { h: crypto.createHash('sha256').update('dev|' + p.b + '|' + p.o + '|' + p.d).digest('hex').slice(0, 16), label: p.b + ' · ' + p.o }; };
  /** Final step of every successful sign-in: session cookie, last login, known-device check (new device → audit alert). */
  const signIn = (c, u, how) => {
    S.throttle.ok(c.ip, u.email); S.users.touchLogin(u);
    c.setSession(S.sessions.create(u.id, c.ip, c.req.headers['user-agent']));
    const d = deviceKey(c.req.headers['user-agent']); u.devices = Array.isArray(u.devices) ? u.devices : [];
    const known = u.devices.find(x => x.h === d.h);
    if (known) known.last = Date.now();
    else { if (u.devices.length) S.audit.log(u, 'login.new-device', u.email, [{ p: 'device', b: '', a: d.label }], c.ip); u.devices.unshift({ h: d.h, label: d.label, first: Date.now(), last: Date.now() }); u.devices = u.devices.slice(0, 20); }
    S.users.save();
    S.audit.log(u, how === 'recovery' ? 'login.recovery-code' : 'login', u.email, how ? [{ p: '2fa', b: '', a: how }] : [], c.ip);
    return { ok: true, user: pub(u), csrf: c.csrf };
  };

  // ---------------- public diagnostics + session ----------------
  route('GET', '/api/admin/health', null, c => {
    let writable = false; try { const f = path.join(S.dataDir, '.w-' + rid(3)); fs.writeFileSync(f, '1'); fs.unlinkSync(f); writable = true; } catch (e) { /* no */ }
    const missing = []; if (!S.env.ADMIN_PASSWORD) missing.push('ADMIN_PASSWORD'); if (!S.env.ADMIN_EMAIL && !S.fallbackEmail) missing.push('ADMIN_EMAIL');
    return { ok: true, server: 'whsto', version: S.version, needsSetup: S.users.count() === 0, missing: S.users.count() === 0 ? missing : [], dataWritable: writable, secureCookies: S.prod, authed: !!c.user };
  });
  route('POST', '/api/admin/login', null, async c => {
    const email = clip(c.body.email, 120).trim().toLowerCase(), pw = String(c.body.password || '');
    if (S.users.count() === 0) throw new HttpError(503, 'لا يوجد مستخدمو إدارة: اضبط ADMIN_PASSWORD (و ADMIN_EMAIL) على الخادم ثم أعد التشغيل', { code: 'no-admin' });
    const t = S.throttle.check(c.ip, email);
    if (t.locked) { S.audit.log({ email }, 'login.locked', email, [], c.ip); throw new HttpError(429, 'محاولات كثيرة. أعد المحاولة بعد ' + Math.ceil(t.retryAfter / 60) + ' دقيقة', { code: 'locked', retryAfter: t.retryAfter }); }
    const u = await S.users.verify(email, pw);
    if (!u) { S.throttle.fail(c.ip, email); S.audit.log({ email }, 'login.failed', email, [], c.ip); throw new HttpError(401, 'البريد أو كلمة المرور غير صحيحة', { code: 'invalid' }); }
    if (u.totp && u.totp.on) { S.audit.log(u, 'login.password-ok', u.email, [], c.ip); return { ok: true, twofa: true, ticket: newTicket(u, c.ip) }; }
    return signIn(c, u, null);
  });
  route('POST', '/api/admin/login/2fa', null, c => {
    const tk = String(c.body.ticket || ''), t = tickets.get(tk);
    if (!t || t.exp < Date.now()) { tickets.delete(tk); throw new HttpError(401, 'انتهت مهلة التحقق، سجّل الدخول من جديد', { code: 'ticket' }); }
    const u = S.users.byId(t.uid); if (!u || u.disabled) { tickets.delete(tk); throw new HttpError(401, 'انتهت مهلة التحقق، سجّل الدخول من جديد', { code: 'ticket' }); }
    const lock = S.throttle.check(c.ip, u.email); if (lock.locked) { tickets.delete(tk); throw new HttpError(429, 'محاولات كثيرة. أعد المحاولة لاحقًا', { code: 'locked', retryAfter: lock.retryAfter }); }
    const how = checkSecondFactor(u, c.body.code);
    if (!how) {
      t.tries++; S.throttle.fail(c.ip, u.email); S.audit.log(u, 'login.2fa-failed', u.email, [], c.ip);
      if (t.tries >= 5) tickets.delete(tk);
      throw new HttpError(401, 'رمز التحقق غير صحيح', { code: 'invalid-code' });
    }
    tickets.delete(tk);
    return signIn(c, u, how);
  });
  route('POST', '/api/admin/logout', 'any', c => { S.sessions.destroy(c.sid); c.setSession(null); audit(c, 'logout', c.user.email); return { ok: true }; }, { no2fa: true });
  route('POST', '/api/admin/logout-all', 'any', c => { const n = S.sessions.destroyUser(c.user.id); c.setSession(null); audit(c, 'logout-all', c.user.email, [{ p: 'sessions', b: String(n), a: '0' }]); return { ok: true, closed: n }; }, { no2fa: true });
  route('GET', '/api/admin/me', 'any', c => {
    const perms = ALL_PERMS.filter(p => allowed(c.user.role, p));
    const must2fa = S.require2fa.includes(c.user.role) && !(c.user.totp && c.user.totp.on);
    return { user: pub(c.user), perms, roles: ROLES, assignable: ROLES.filter(r => outranks(c.user.role, r)), modules: [perms.includes('content:write') ? 'editor' : null, perms.includes('users:manage') ? 'owner' : null].filter(Boolean), sessions: S.sessions.countUser(c.user.id), secure: S.prod, csrf: c.csrf, must2fa, recoveryLeft: c.user.totp && c.user.totp.on ? (c.user.totp.rc || []).length : null, deploy: S.deployer.cfg.enabled, version: S.version };
  }, { no2fa: true });
  route('POST', '/api/admin/account/password', 'any', async c => {
    try { await S.users.changePassword(c.user.id, String(c.body.old || ''), String(c.body.new || '')); } catch (e) { userErr(e); }
    const n = S.sessions.destroyUser(c.user.id, c.sid); audit(c, 'account.password', c.user.email, [{ p: 'other_sessions_closed', b: '', a: String(n) }]); return { ok: true, closed: n };
  }, { no2fa: true });

  // ---------------- my security: two-factor sign-in, sessions and devices ----------------
  route('POST', '/api/admin/account/2fa/setup', 'any', c => {
    if (c.user.totp && c.user.totp.on) throw new HttpError(409, 'التحقق بخطوتين مفعّل بالفعل');
    const secret = TOTP.newSecret(); c.user.totpPending = { s: S.box.seal(secret), exp: Date.now() + 15 * 60e3 }; S.users.save();
    return { ok: true, secret, uri: TOTP.otpauthUri(secret, c.user.email) };
  }, { no2fa: true });
  route('POST', '/api/admin/account/2fa/enable', 'any', c => {
    const p = c.user.totpPending; if (!p || p.exp < Date.now()) throw new HttpError(400, 'ابدأ الإعداد من جديد (انتهت مهلة المفتاح)');
    let secret; try { secret = S.box.open(p.s); } catch (e) { throw new HttpError(400, 'ابدأ الإعداد من جديد'); }
    const st = TOTP.verify(secret, c.body.code); if (st < 0) throw new HttpError(400, 'رمز التحقق غير صحيح — تأكد من وقت الهاتف', { code: 'invalid-code' });
    const codes = TOTP.recoveryCodes();
    c.user.totp = { on: true, s: p.s, last: st, at: Date.now(), rc: codes.map(TOTP.hashCode) }; c.user.totpPending = null; S.users.save();
    const n = S.sessions.destroyUser(c.user.id, c.sid);
    audit(c, 'account.2fa-enable', c.user.email, [{ p: 'other_sessions_closed', b: '', a: String(n) }]);
    return { ok: true, recovery: codes };
  }, { no2fa: true });
  route('POST', '/api/admin/account/2fa/disable', 'any', async c => {
    if (!c.user.totp || !c.user.totp.on) throw new HttpError(409, 'التحقق بخطوتين غير مفعّل');
    if (S.require2fa.includes(c.user.role)) throw new HttpError(403, 'سياسة الخادم تفرض التحقق بخطوتين على هذا الدور');
    if (!(await S.users.verify(c.user.email, String(c.body.password || '')))) throw new HttpError(403, 'كلمة المرور غير صحيحة', { code: 'bad-password' });
    if (!checkSecondFactor(c.user, c.body.code)) throw new HttpError(403, 'رمز التحقق غير صحيح', { code: 'invalid-code' });
    c.user.totp = null; S.users.save(); audit(c, 'account.2fa-disable', c.user.email); return { ok: true };
  }, { no2fa: true });
  route('POST', '/api/admin/account/2fa/recovery', 'any', async c => {
    if (!c.user.totp || !c.user.totp.on) throw new HttpError(409, 'التحقق بخطوتين غير مفعّل');
    if (!(await S.users.verify(c.user.email, String(c.body.password || '')))) throw new HttpError(403, 'كلمة المرور غير صحيحة', { code: 'bad-password' });
    const codes = TOTP.recoveryCodes(); c.user.totp.rc = codes.map(TOTP.hashCode); S.users.save(); audit(c, 'account.2fa-recovery-renew', c.user.email); return { ok: true, recovery: codes };
  }, { no2fa: true });
  route('GET', '/api/admin/account/sessions', 'any', c => ({
    items: S.sessions.listUser(c.user.id, c.sid).map(s => { const p = parseUA(s.ua); return { id: s.id, created: s.created, last: s.last, ip: s.ip, device: p.b + ' · ' + p.o, kind: p.d, current: s.current }; }),
    devices: (c.user.devices || []).map(d => ({ label: d.label, first: d.first, last: d.last }))
  }), { no2fa: true });
  route('DELETE', '/api/admin/account/sessions/:id', 'any', c => {
    if (!S.sessions.destroyHandle(c.user.id, c.params.id)) throw new HttpError(404, 'الجلسة غير موجودة');
    audit(c, 'account.session-revoke', c.params.id); return { ok: true };
  }, { no2fa: true });

  // ---------------- dashboard / notifications / search ----------------
  const recentFor = (u, n) => S.audit.recent(n, e => (u.role === 'super_admin' || u.role === 'admin') || (u.role === 'editor' && CONTENT_ACT.test(e.action)));
  const SEC_ACT = /^(login\.(failed|locked|new-device|2fa-failed|recovery-code)|denied|user\.|account\.2fa)/;
  const security = () => {
    const since = Date.now() - 864e5, recent = S.audit.recent(400, e => SEC_ACT.test(e.action));
    const last24 = recent.filter(e => e.ts >= since), count = a => last24.filter(e => e.action === a).length;
    const users = S.users.d.users.filter(u => !u.disabled);
    return { failed24h: count('login.failed') + count('login.2fa-failed'), locked24h: count('login.locked'), newDevices24h: count('login.new-device'), denied24h: count('denied'), without2fa: users.filter(u => !(u.totp && u.totp.on)).map(u => ({ email: u.email, role: u.role })), require2fa: S.require2fa, items: recent.slice(0, 30) };
  };
  route('GET', '/api/admin/dashboard', 'any', c => {
    const out = { role: c.user.role, host: c.req.headers.host };
    if (allowed(c.user.role, 'content:read')) { const d = D(), p = S.store.published(); out.apps = { total: d.apps.length, shown: d.apps.filter(a => a.show !== false).length, published: p.apps.length }; out.dirty = S.store.dirty(); out.publishedAt = (p._meta || {}).publishedAt || null; out.buttons = d.buttons.filter(b => b.enabled).length; }
    if (allowed(c.user.role, 'stats:read')) { const h = siteHost(), s = S.tracker.stats({ days: 7, host: h, compare: true }), a = S.tracker.stats(0, h); out.stats = { visitors: s.visitors, sessions: s.sessions, pageviews: s.pv, downloads: s.dlTotal, clicks: s.clkTotal, days: s.days, totalDownloads: a.dlTotal, totalPageviews: a.pv, realtime: s.realtime, previous: s.previous, alerts: s.alerts, vitals: s.vitals }; }
    if (allowed(c.user.role, 'audit:read')) { const sec = security(); out.security = { failed24h: sec.failed24h, locked24h: sec.locked24h, newDevices24h: sec.newDevices24h, without2fa: sec.without2fa.length }; }
    if (allowed(c.user.role, 'content:read')) out.deploy = { enabled: S.deployer.cfg.enabled, last: S.deployer.status().last };
    out.me2fa = !!(c.user.totp && c.user.totp.on);
    if (allowed(c.user.role, 'messages:read')) out.messages = { unread: S.messages.unread(), total: S.messages.all().length };
    if (allowed(c.user.role, 'users:manage')) { const l = S.users.list(); out.admins = { total: l.length, active: l.filter(u => !u.disabled).length }; }
    out.recent = recentFor(c.user, 12);
    return out;
  });
  route('GET', '/api/admin/notifications', 'any', c => {
    const seen = (S.users.byId(c.user.id) || {}).notifSeen || 0;
    return { unread: allowed(c.user.role, 'messages:read') ? S.messages.unread() : 0, dirty: allowed(c.user.role, 'content:read') ? S.store.dirty() : false, seen, items: recentFor(c.user, 10).filter(e => e.uid !== c.user.id) };
  });
  route('POST', '/api/admin/notifications/seen', 'any', c => { const u = S.users.byId(c.user.id); u.notifSeen = Date.now(); S.users.save(); return { ok: true }; });
  route('GET', '/api/admin/search', 'any', c => {
    const q = clip(c.query.q || '', 60).trim().toLowerCase(); const out = []; if (q.length < 2) return { items: out };
    const has = (...s) => s.some(x => String(x || '').toLowerCase().includes(q));
    if (allowed(c.user.role, 'content:read')) {
      const d = D();
      for (const a of d.apps) if (has(a.name, a.slug, a.tagline.ar, a.tagline.en, a.tagline.fr, ...(a.category && typeof a.category === 'object' ? Object.values(a.category) : [a.category]))) out.push({ type: 'app', label: a.name, sub: appBase(a), hash: '#/apps/' + a.id });
      for (const [k, s] of Object.entries(S.renderer.registry)) { const v = d.slots && d.slots[k]; if (s.kind === 'text' && (has(k, s.def.ar, s.def.en) || (v && typeof v === 'object' && has(v.ar, v.en)))) out.push({ type: 'text', label: (v && v.ar) || s.def.ar || s.def.en || k, sub: k, hash: '#/content/texts/' + slotPrefix(k) + '?k=' + encodeURIComponent(k) }); if (out.length > 30) break; }
      for (const [k, doc] of Object.entries(d.docs)) if (has(k, doc.title.ar, doc.title.en)) out.push({ type: 'doc', label: doc.title.ar || doc.title.en, sub: k, hash: '#/content/docs/' + encodeURIComponent(k) });
      for (const b of d.buttons) if (has(b.label.ar, b.label.en, b.url)) out.push({ type: 'button', label: b.label.ar || b.label.en, sub: b.scope + ' · ' + b.url, hash: '#/buttons' });
    }
    if (allowed(c.user.role, 'messages:read')) for (const m of S.messages.list({ limit: 300 })) if (has(m.name, m.email, m.message)) out.push({ type: 'message', label: m.name + ' — ' + m.message.slice(0, 50), sub: m.email, hash: '#/messages' });
    if (allowed(c.user.role, 'users:manage')) for (const u of S.users.list()) if (has(u.email, u.name)) out.push({ type: 'user', label: u.email, sub: u.role, hash: '#/users' });
    return { items: out.slice(0, 25) };
  });
  // analytics: ?days=N (v3) or ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive, UTC); compare=1 adds the previous period + alerts
  const siteHost = () => { try { return new URL(S.origin).host; } catch (e) { return ''; } };
  const range = q => {
    const d = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? Date.parse(v + 'T00:00:00Z') : NaN);
    const f = d(q.from), t = d(q.to);
    if (Number.isFinite(f)) { const to = Number.isFinite(t) ? t + 864e5 - 1 : Date.now(); if (to < f || to - f > 3660 * 864e5) throw new HttpError(400, 'نطاق تاريخ غير صالح'); return { from: f, to, host: siteHost() }; }
    return { days: Math.max(0, Math.min(3650, +q.days || 0)), host: siteHost() };
  };
  route('GET', '/api/admin/stats', 'stats:read', c => S.tracker.stats(Object.assign(range(c.query), { compare: c.query.compare === '1' })));
  route('GET', '/api/admin/stats/export.csv', 'stats:export', c => {
    const r = range(c.query); audit(c, 'stats.export', 'csv');
    const name = 'whsto-analytics-' + new Date(r.from || Date.now() - (r.days || 0) * 864e5).toISOString().slice(0, 10) + '.csv';
    return { __raw: true, body: S.tracker.csv(r), headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + name + '"' } };
  });
  route('GET', '/api/admin/security', 'audit:read', () => security());

  // ---------------- content: read ----------------
  route('GET', '/api/admin/content', 'content:read', () => ({
    draft: D(), dirty: S.store.dirty(), published_meta: S.store.published()._meta,
    constants: { placements: M.PLACEMENTS, kinds: M.KINDS, sections: M.SECTIONS, card_classes: M.CARD_CLASSES }
  }));
  route('GET', '/api/admin/slots', 'content:read', c => {
    const d = D(), page = clip(c.query.page || '', 20); const pages = {};
    const items = [];
    for (const s of Object.values(S.renderer.registry)) { const p = slotPrefix(s.key); pages[p] = (pages[p] || 0) + 1; if (!page || p === page) items.push({ key: s.key, kind: s.kind, def: s.def, value: (d.slots || {})[s.key] === undefined ? null : d.slots[s.key] }); }
    return { pages, items };
  });
  // ---------------- content: write ----------------
  const editWith = (c, action, target, mut) => { const r = S.store.edit(mut, by(c)); audit(c, action, target, diff(stripMeta(r.before), stripMeta(r.after))); return r; };
  route('PUT', '/api/admin/site', 'content:write', c => { editWith(c, 'site.update', 'site', d => { d.site = M.normalizeSite(c.body, d.site); }); return { ok: true, site: D().site, dirty: S.store.dirty() }; });
  route('PUT', '/api/admin/meta', 'content:write', c => { editWith(c, 'meta.update', 'meta', d => { d.meta = M.normalizeMeta(c.body, d.meta); }); return { ok: true, dirty: S.store.dirty() }; });
  route('PUT', '/api/admin/slots', 'content:write', c => {
    const inc = c.body && c.body.slots; if (!inc || typeof inc !== 'object') throw new HttpError(400, 'slots مطلوب');
    editWith(c, 'slots.update', Object.keys(inc).slice(0, 3).join(','), d => {
      d.slots = d.slots || {};
      for (const [k, v] of Object.entries(inc)) {
        const reg = S.renderer.registry[k]; if (!reg) throw new M.ValidationError('حقل غير معروف: ' + k);
        if (v === null) { delete d.slots[k]; continue; }
        if (reg.kind === 'text' || reg.kind === 'html') {
          const cur = d.slots[k] && typeof d.slots[k] === 'object' ? Object.assign({}, d.slots[k]) : {};
          for (const l of M.LANGS) { if (v[l] === null) delete cur[l]; else if (typeof v[l] === 'string') Object.assign(cur, M.normalizeSlot(k, { [l]: v[l] }, S.renderer.registry)[l] !== undefined ? { [l]: M.normalizeSlot(k, { [l]: v[l] }, S.renderer.registry)[l] } : {}); }
          if (Object.keys(cur).length) d.slots[k] = cur; else delete d.slots[k];
        } else d.slots[k] = M.normalizeSlot(k, v, S.renderer.registry);
      }
    }); return { ok: true, dirty: S.store.dirty() };
  });

  route('GET', '/api/admin/apps', 'content:read', () => { const d = D(), p = S.store.published(); return { apps: d.apps.map(a => Object.assign({}, a, { _state: appState(a, p.apps), _path: appBase(a), _docs: { privacy: !!d.docs[a.id + ':privacy'], terms: !!d.docs[a.id + ':terms'], 'delete-account': !!d.docs[a.id + ':delete-account'] } })) }; });
  route('POST', '/api/admin/apps', 'content:write', c => {
    let created; editWith(c, 'app.create', clip(c.body.slug, 40), d => { const a = M.normalizeApp(Object.assign({ order: d.apps.length }, c.body), d.apps, null); d.apps.push(a); created = a; }); return { ok: true, app: created };
  });
  route('POST', '/api/admin/apps/reorder', 'content:write', c => {
    const ids = Array.isArray(c.body.ids) ? c.body.ids : []; editWith(c, 'app.reorder', 'apps', d => { ids.forEach((id, i) => { findApp(d, id).order = i; }); d.apps.filter(a => !ids.includes(a.id)).forEach((a, i) => { a.order = ids.length + i; }); }); return { ok: true };
  });
  route('PUT', '/api/admin/apps/:id', 'content:write', c => {
    let saved; editWith(c, 'app.update', c.params.id, d => { const old = findApp(d, c.params.id); saved = M.normalizeApp(c.body, d.apps, old); d.apps[d.apps.indexOf(old)] = saved; }); return { ok: true, app: saved };
  });
  route('DELETE', '/api/admin/apps/:id', 'content:write', c => {
    editWith(c, 'app.delete', c.params.id, d => { const a = findApp(d, c.params.id); d.apps = d.apps.filter(x => x !== a); d.buttons = d.buttons.filter(b => b.scope !== 'app:' + a.id); for (const k of Object.keys(d.docs)) if (k.startsWith(a.id + ':')) delete d.docs[k]; }); return { ok: true };
  });

  const crud = (name, list, norm, extra) => {
    const act = n => name + '.' + n;
    route('GET', '/api/admin/' + list, 'content:read', () => ({ items: D()[list] }));
    route('POST', '/api/admin/' + list, 'content:write', c => { let item; editWith(c, act('create'), name, d => { item = norm(c.body, null, d); d[list].push(item); }); return { ok: true, item }; });
    route('PUT', '/api/admin/' + list + '/:id', 'content:write', c => { let item; editWith(c, act('update'), c.params.id, d => { const old = d[list].find(x => x.id === c.params.id); if (!old) throw new HttpError(404, 'غير موجود'); item = norm(c.body, old, d); d[list][d[list].indexOf(old)] = item; }); return { ok: true, item }; });
    route('DELETE', '/api/admin/' + list + '/:id', 'content:write', c => { editWith(c, act('delete'), c.params.id, d => { const n = d[list].length; d[list] = d[list].filter(x => x.id !== c.params.id); if (d[list].length === n) throw new HttpError(404, 'غير موجود'); }); return { ok: true }; });
    route('POST', '/api/admin/' + list + '/reorder', 'content:write', c => { const ids = Array.isArray(c.body.ids) ? c.body.ids : []; editWith(c, act('reorder'), list, d => { ids.forEach((id, i) => { const x = d[list].find(y => y.id === id); if (x && 'order' in x) x.order = i + 1; }); if (list !== 'buttons' && list !== 'apps') { const m = new Map(d[list].map(x => [x.id, x])); d[list] = [...ids.filter(i => m.has(i)).map(i => m.get(i)), ...d[list].filter(x => !ids.includes(x.id))]; } }); return { ok: true }; });
  };
  crud('button', 'buttons', (b, old, d) => { const n = M.normalizeButton(b, old); if (n.scope.startsWith('app:') && !d.apps.some(a => a.id === n.scope.slice(4))) throw new M.ValidationError('التطبيق المحدد غير موجود'); return n; });
  crud('news', 'news', (b, old, d) => M.normalizeNews(b, old, d.news));
  crud('banner', 'banners', (b, old) => M.normalizeBanner(b, old));

  const DOCKEY = /^(privacy|terms|[a-z0-9-]+:(privacy|terms|delete-account|support))$/;
  const docKey = k => { if (!DOCKEY.test(k)) throw new HttpError(400, 'مفتاح الصفحة غير صالح'); return k; };
  route('GET', '/api/admin/docs', 'content:read', () => ({ items: Object.entries(D().docs).map(([key, d]) => ({ key, title: d.title, appId: key.includes(':') ? key.split(':')[0] : null })) }));
  route('GET', '/api/admin/docs/:key', 'content:read', c => { const d = D().docs[docKey(c.params.key)]; if (!d) throw new HttpError(404, 'غير موجود'); return { key: c.params.key, doc: d }; });
  route('PUT', '/api/admin/docs/:key', 'content:write', c => {
    const key = docKey(c.params.key); let doc;
    editWith(c, 'doc.update', key, d => { if (key.includes(':') && !d.apps.some(a => a.id === key.split(':')[0])) throw new M.ValidationError('التطبيق غير موجود'); doc = M.normalizeDoc(c.body); d.docs[key] = doc; });
    return { ok: true, doc };
  });
  route('DELETE', '/api/admin/docs/:key', 'content:write', c => { const key = docKey(c.params.key); if (!key.includes(':')) throw new HttpError(400, 'لا يمكن حذف صفحات الموقع الأساسية'); editWith(c, 'doc.delete', key, d => { if (!d.docs[key]) throw new HttpError(404, 'غير موجود'); delete d.docs[key]; }); return { ok: true }; });

  // ---------------- publish / versions ----------------
  route('POST', '/api/admin/publish', 'content:publish', c => {
    if (c.body.confirm !== true) throw new HttpError(400, 'يلزم تأكيد النشر');
    const changes = diff(stripMeta(S.store.published()), stripMeta(S.store.draft()));
    const r = S.store.publish(by(c)); if (!r.changed) throw new HttpError(409, 'لا توجد تغييرات غير منشورة');
    audit(c, 'publish', r.snapshot, changes);
    let deploy = null;
    if (S.deployer.cfg.enabled && S.deployer.cfg.auto) { deploy = 'started'; S.deployer.run(c.user.id).then(x => S.audit.log(c.user, x.ok ? 'deploy' : 'deploy.failed', x.commit || '', [{ p: 'result', b: '', a: x.ok ? (x.changed ? x.uploaded + ' files' : 'no change') : x.error }], c.ip)); }
    return { ok: true, snapshot: r.snapshot, publishedAt: S.store.published()._meta.publishedAt, deploy };
  });
  // ---------------- GitHub Pages ----------------
  route('GET', '/api/admin/deploy', 'content:read', async c => Object.assign(S.deployer.status(), c.query.pages === '1' && allowed(c.user.role, 'deploy:run') ? { pages: await S.deployer.pagesBuild() } : {}));
  route('POST', '/api/admin/deploy', 'deploy:run', async c => {
    if (c.body.confirm !== true) throw new HttpError(400, 'يلزم تأكيد النشر');
    // only the PUBLISHED content is ever deployed; an unpublished draft stays private
    let r; try { r = await S.deployer.run(c.user.id); } catch (e) { throw new HttpError(e.status || 500, e.message); }
    S.audit.log(c.user, r.ok ? 'deploy' : 'deploy.failed', r.commit || '', [{ p: 'result', b: '', a: r.ok ? (r.changed ? r.uploaded + ' uploaded, ' + r.deleted + ' removed' : 'no change') : r.error }], c.ip);
    if (!r.ok) throw new HttpError(502, 'فشل النشر إلى GitHub Pages: ' + r.error, { result: r });
    return Object.assign({ ok: true }, r);
  });
  route('POST', '/api/admin/discard', 'content:publish', c => {
    if (c.body.confirm !== true) throw new HttpError(400, 'يلزم التأكيد');
    if (!S.store.dirty()) throw new HttpError(409, 'لا توجد تغييرات لإلغائها');
    const changes = diff(stripMeta(S.store.published()), stripMeta(S.store.draft())); S.store.discard(by(c)); audit(c, 'discard', 'draft', changes); return { ok: true };
  });
  route('GET', '/api/admin/versions', 'content:read', () => ({ items: S.store.versions(), publishedAt: S.store.published()._meta.publishedAt, dirty: S.store.dirty() }));
  route('POST', '/api/admin/versions/:id/restore', 'versions:restore', c => {
    if (c.body.confirm !== true) throw new HttpError(400, 'يلزم تأكيد الاستعادة');
    const r = S.store.restore(c.params.id, by(c)); if (!r) throw new HttpError(404, 'النسخة غير موجودة');
    audit(c, 'restore', c.params.id, [{ p: 'snapshot_of_previous', b: '', a: r.snapshot }]); return { ok: true, snapshot: r.snapshot };
  });

  route('GET', '/api/admin/changes', 'content:read', () => ({ items: diff(stripMeta(S.store.published()), stripMeta(S.store.draft()), 40), dirty: S.store.dirty() }));
  route('GET', '/api/admin/backup', 'backup:export', c => { audit(c, 'backup.export', 'content'); return { exportedAt: new Date().toISOString(), published: S.store.published(), draft: S.store.draft() }; });

  // ---------------- uploads ----------------
  route('POST', '/api/admin/upload', 'media:write', async c => {
    let r; try { r = await uploads.receive(c.req, { dir: S.uploadDir, filename: c.query.filename, kind: c.query.kind, limits: S.limits }); } catch (e) { if (e instanceof uploads.UploadError) throw new HttpError(e.status, e.message); throw e; }
    // With R2 configured the file is also stored in the bucket and the content uses its public CDN URL (static pages cannot reach /uploads/)
    let url = r.url, storage = 'local';
    if (S.r2.enabled) { try { url = await S.r2.put(r.name, path.join(S.uploadDir, r.name), { size: r.size, sha256: r.sha256, type: r.mime }); storage = 'r2'; } catch (e) { S.audit.log(c.user, 'upload.r2-failed', r.name, [{ p: 'error', b: '', a: String(e.message).slice(0, 120) }], c.ip); } }
    audit(c, 'upload', r.name, [{ p: 'size', b: '', a: String(r.size) }, { p: 'sha256', b: '', a: r.sha256.slice(0, 16) }, { p: 'storage', b: '', a: storage }]);
    return { ok: true, url, local: r.url, storage, name: r.name, size: r.size, sha256: r.sha256, type: r.type };
  }, { raw: true });
  route('GET', '/api/admin/storage', 'media:write', () => ({ r2: { enabled: S.r2.enabled, missing: S.r2.enabled ? [] : S.r2.missing, partial: !!S.r2.partial, publicUrl: S.r2.enabled ? S.r2.publicUrl : '' }, limits: S.limits }));
  route('POST', '/api/admin/storage/test', 'storage:test', async c => {
    if (!S.r2.enabled) throw new HttpError(503, 'R2 غير مُعدّ على الخادم: ' + (S.r2.missing || []).join(', '));
    const r = await S.r2.selfTest(); audit(c, 'storage.test', 'r2', [{ p: 'ok', b: '', a: String(r.ok) }]); return r;
  });
  const usedUrls = () => { const s = JSON.stringify(D()) + JSON.stringify(S.store.published()); return u => s.includes(u); };
  route('GET', '/api/admin/uploads', 'content:read', () => {
    const used = usedUrls(); let files = []; try { files = fs.readdirSync(S.uploadDir).filter(f => !f.startsWith('.')); } catch (e) { /* empty */ }
    return { items: files.map(f => { const st = fs.statSync(path.join(S.uploadDir, f)); return { name: f, url: '/uploads/' + f, size: st.size, ts: st.mtimeMs, used: used('/uploads/' + f) }; }).sort((a, b) => b.ts - a.ts) };
  });
  route('DELETE', '/api/admin/uploads/:name', 'media:write', c => {
    const n = c.params.name; if (!/^[a-z0-9]{8}-[a-z0-9-]+\.[a-z0-9]{2,4}$/.test(n)) throw new HttpError(400, 'اسم غير صالح');
    if (usedUrls()('/uploads/' + n)) throw new HttpError(409, 'الملف مستخدم في المحتوى (مسودة أو منشور)');
    try { fs.unlinkSync(path.join(S.uploadDir, n)); } catch (e) { throw new HttpError(404, 'غير موجود'); }
    if (S.r2.enabled) S.r2.del(n).catch(() => {});
    audit(c, 'upload.delete', n); return { ok: true };
  });

  // ---------------- messages ----------------
  route('GET', '/api/admin/messages', 'messages:read', c => ({ items: S.messages.list({ unread: c.query.unread === '1' }), unread: S.messages.unread() }));
  route('POST', '/api/admin/messages/:id/read', 'messages:mark', c => { const m = S.messages.setRead(c.params.id, c.body.read !== false); if (!m) throw new HttpError(404, 'غير موجودة'); audit(c, 'message.read', c.params.id, [{ p: 'read', b: String(!m.read), a: String(m.read) }]); return { ok: true, message: m }; });
  route('DELETE', '/api/admin/messages/:id', 'messages:delete', c => { const m = S.messages.remove(c.params.id); if (!m) throw new HttpError(404, 'غير موجودة'); audit(c, 'message.delete', c.params.id, [{ p: 'from', b: m.email, a: '' }]); return { ok: true }; });

  // ---------------- audit + users (owner) ----------------
  route('GET', '/api/admin/audit', 'audit:read', c => {
    const t = v => { if (!v) return undefined; const n = /^\d+$/.test(v) ? +v : Date.parse(v); return Number.isFinite(n) ? n : undefined; };
    return S.audit.query({ actor: clip(c.query.actor, 120), action: clip(c.query.action, 40), from: t(c.query.from), to: t(c.query.to), q: clip(c.query.q, 80), limit: Math.min(300, +c.query.limit || 100), offset: Math.max(0, +c.query.offset || 0) });
  });
  // No self-escalation, no acting upward: an actor manages only accounts strictly below its role (a super admin manages everyone else),
  // can only hand out roles below its own, and never changes its own role or status here.
  const target = (c, id) => {
    const u = S.users.byId(id); if (!u) throw new HttpError(404, 'المستخدم غير موجود');
    if (u.id === c.user.id) throw new HttpError(403, 'لا يمكنك تعديل دورك أو حالتك بنفسك — استخدم صفحة حسابي', { code: 'self' });
    if (!outranks(c.user.role, u.role)) { S.audit.log(c.user, 'denied', 'user:' + u.email, [], c.ip); throw new HttpError(403, 'لا يمكنك إدارة حساب بدور مساوٍ لدورك أو أعلى', { code: 'rank' }); }
    return u;
  };
  const assignable = (c, role) => { if (role !== undefined && !outranks(c.user.role, role)) { S.audit.log(c.user, 'denied', 'role:' + role, [], c.ip); throw new HttpError(403, 'لا يمكنك منح دور مساوٍ لدورك أو أعلى', { code: 'rank' }); } };
  route('GET', '/api/admin/users', 'users:manage', c => ({ items: S.users.list().map(u => Object.assign(u, { sessions: S.sessions.countUser(u.id), manageable: u.id !== c.user.id && outranks(c.user.role, u.role) })), roles: ROLES, assignable: ROLES.filter(r => outranks(c.user.role, r)) }));
  route('POST', '/api/admin/users', 'users:manage', async c => {
    if (!ROLES.includes(c.body.role)) throw new HttpError(400, 'دور غير صالح');
    assignable(c, c.body.role);
    let u; try { u = await S.users.create({ email: c.body.email, name: c.body.name, role: c.body.role, password: c.body.password }); } catch (e) { userErr(e); }
    audit(c, 'user.create', u.email, [{ p: 'role', b: '', a: u.role }]); return { ok: true, user: pub(u) };
  });
  route('PUT', '/api/admin/users/:id', 'users:manage', c => {
    target(c, c.params.id); assignable(c, c.body.role);
    let r; try { r = S.users.update(c.params.id, { role: c.body.role, disabled: c.body.disabled, name: c.body.name }); } catch (e) { userErr(e); }
    if (r.after.disabled) S.sessions.destroyUser(c.params.id);
    audit(c, 'user.update', r.after.email, diff(r.before, r.after)); return { ok: true, user: r.after };
  });
  route('POST', '/api/admin/users/:id/reset-password', 'users:manage', async c => {
    target(c, c.params.id); let u; try { u = await S.users.resetPassword(c.params.id, String(c.body.password || '')); } catch (e) { userErr(e); }
    const n = S.sessions.destroyUser(u.id); audit(c, 'user.reset-password', u.email, [{ p: 'sessions_closed', b: '', a: String(n) }]); return { ok: true };
  });
  route('POST', '/api/admin/users/:id/reset-2fa', 'users:manage', c => {
    const u = target(c, c.params.id); if (!u.totp || !u.totp.on) throw new HttpError(409, 'التحقق بخطوتين غير مفعّل لهذا الحساب');
    u.totp = null; u.totpPending = null; S.users.save(); const n = S.sessions.destroyUser(u.id);
    audit(c, 'user.reset-2fa', u.email, [{ p: 'sessions_closed', b: '', a: String(n) }]); return { ok: true };
  });
  route('POST', '/api/admin/users/:id/logout', 'users:manage', c => { const u = target(c, c.params.id); const n = S.sessions.destroyUser(u.id); audit(c, 'user.logout', u.email, [{ p: 'sessions_closed', b: '', a: String(n) }]); return { ok: true, closed: n }; });
  return R;
}
module.exports = { buildRoutes, ALL_PERMS };

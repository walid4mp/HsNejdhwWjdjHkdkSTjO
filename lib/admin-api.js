'use strict';
// All /api/admin/* routes. Every route declares the permission it needs; app.js enforces auth + role + CSRF
// BEFORE any handler runs (deny by default).
const fs = require('fs'), path = require('path');
const { clip, rid } = require('./util');
const { HttpError } = require('./http');
const M = require('./model');
const { can, pub, UserError, ROLES, PERMS } = require('./users');
const { diff } = require('./audit');
const uploads = require('./uploads');
const { appBase } = require('./render');
const { clone } = require('./store');
const { stripTags } = require('./html');

const ALL_PERMS = ['content:read', 'content:write', 'content:publish', 'versions:restore', 'stats:read', 'messages:read', 'messages:mark', 'messages:delete', 'audit:read', 'users:manage'];
// versions:restore, messages:delete and audit:read exist only in the owner's wildcard, so they are owner-only by construction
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

  // ---------------- public diagnostics + session ----------------
  route('GET', '/api/admin/health', null, c => {
    let writable = false; try { const f = path.join(S.dataDir, '.w-' + rid(3)); fs.writeFileSync(f, '1'); fs.unlinkSync(f); writable = true; } catch (e) { /* no */ }
    const missing = []; if (!S.env.ADMIN_PASSWORD) missing.push('ADMIN_PASSWORD'); if (!S.env.ADMIN_EMAIL && !S.fallbackEmail) missing.push('ADMIN_EMAIL');
    return { ok: true, server: 'whsto', needsSetup: S.users.count() === 0, missing: S.users.count() === 0 ? missing : [], dataWritable: writable, secureCookies: S.prod, authed: !!c.user };
  });
  route('POST', '/api/admin/login', null, async c => {
    const email = clip(c.body.email, 120).trim().toLowerCase(), pw = String(c.body.password || '');
    if (S.users.count() === 0) throw new HttpError(503, 'لا يوجد مستخدمو إدارة: اضبط ADMIN_PASSWORD (و ADMIN_EMAIL) على الخادم ثم أعد التشغيل', { code: 'no-admin' });
    const t = S.throttle.check(c.ip, email);
    if (t.locked) { S.audit.log({ email }, 'login.locked', email, [], c.ip); throw new HttpError(429, 'محاولات كثيرة. أعد المحاولة بعد ' + Math.ceil(t.retryAfter / 60) + ' دقيقة', { code: 'locked', retryAfter: t.retryAfter }); }
    const u = await S.users.verify(email, pw);
    if (!u) { S.throttle.fail(c.ip, email); S.audit.log({ email }, 'login.failed', email, [], c.ip); throw new HttpError(401, 'البريد أو كلمة المرور غير صحيحة', { code: 'invalid' }); }
    S.throttle.ok(c.ip, email); S.users.touchLogin(u);
    c.setSession(S.sessions.create(u.id, c.ip, c.req.headers['user-agent']));
    S.audit.log(u, 'login', u.email, [], c.ip);
    return { ok: true, user: pub(u), csrf: c.csrf };
  });
  route('POST', '/api/admin/logout', 'any', c => { S.sessions.destroy(c.sid); c.setSession(null); audit(c, 'logout', c.user.email); return { ok: true }; });
  route('POST', '/api/admin/logout-all', 'any', c => { const n = S.sessions.destroyUser(c.user.id); c.setSession(null); audit(c, 'logout-all', c.user.email, [{ p: 'sessions', b: String(n), a: '0' }]); return { ok: true, closed: n }; });
  route('GET', '/api/admin/me', 'any', c => {
    const perms = ALL_PERMS.filter(p => allowed(c.user.role, p));
    return { user: pub(c.user), perms, modules: [perms.includes('content:write') ? 'editor' : null, perms.includes('users:manage') ? 'owner' : null].filter(Boolean), sessions: S.sessions.countUser(c.user.id), secure: S.prod, csrf: c.csrf };
  });
  route('POST', '/api/admin/account/password', 'any', async c => {
    try { await S.users.changePassword(c.user.id, String(c.body.old || ''), String(c.body.new || '')); } catch (e) { userErr(e); }
    const n = S.sessions.destroyUser(c.user.id, c.sid); audit(c, 'account.password', c.user.email, [{ p: 'other_sessions_closed', b: '', a: String(n) }]); return { ok: true, closed: n };
  });

  // ---------------- dashboard / notifications / search ----------------
  const recentFor = (u, n) => S.audit.recent(n, e => (u.role === 'owner') || (u.role === 'editor' && CONTENT_ACT.test(e.action)) || (u.role === 'moderator' && MSG_ACT.test(e.action)));
  route('GET', '/api/admin/dashboard', 'any', c => {
    const out = { role: c.user.role, host: c.req.headers.host };
    if (allowed(c.user.role, 'content:read')) { const d = D(), p = S.store.published(); out.apps = { total: d.apps.length, shown: d.apps.filter(a => a.show !== false).length, published: p.apps.length }; out.dirty = S.store.dirty(); out.publishedAt = (p._meta || {}).publishedAt || null; out.buttons = d.buttons.filter(b => b.enabled).length; }
    if (allowed(c.user.role, 'stats:read')) { const s = S.tracker.stats(7, c.req.headers.host), a = S.tracker.stats(0, c.req.headers.host); out.stats = { visitors: s.visitors, sessions: s.sessions, pageviews: s.pv, downloads: s.dlTotal, clicks: s.clkTotal, days: s.days, totalDownloads: a.dlTotal, totalPageviews: a.pv }; }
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
      for (const a of d.apps) if (has(a.name, a.slug, a.tagline.ar, a.tagline.en, a.category)) out.push({ type: 'app', label: a.name, sub: appBase(a), hash: '#/apps/' + a.id });
      for (const [k, s] of Object.entries(S.renderer.registry)) { const v = d.slots && d.slots[k]; if (s.kind === 'text' && (has(k, s.def.ar, s.def.en) || (v && typeof v === 'object' && has(v.ar, v.en)))) out.push({ type: 'text', label: (v && v.ar) || s.def.ar || s.def.en || k, sub: k, hash: '#/content/texts/' + slotPrefix(k) + '?k=' + encodeURIComponent(k) }); if (out.length > 30) break; }
      for (const [k, doc] of Object.entries(d.docs)) if (has(k, doc.title.ar, doc.title.en)) out.push({ type: 'doc', label: doc.title.ar || doc.title.en, sub: k, hash: '#/content/docs/' + encodeURIComponent(k) });
      for (const b of d.buttons) if (has(b.label.ar, b.label.en, b.url)) out.push({ type: 'button', label: b.label.ar || b.label.en, sub: b.scope + ' · ' + b.url, hash: '#/buttons' });
    }
    if (allowed(c.user.role, 'messages:read')) for (const m of S.messages.list({ limit: 300 })) if (has(m.name, m.email, m.message)) out.push({ type: 'message', label: m.name + ' — ' + m.message.slice(0, 50), sub: m.email, hash: '#/messages' });
    if (allowed(c.user.role, 'users:manage')) for (const u of S.users.list()) if (has(u.email, u.name)) out.push({ type: 'user', label: u.email, sub: u.role, hash: '#/users' });
    return { items: out.slice(0, 25) };
  });
  route('GET', '/api/admin/stats', 'stats:read', c => S.tracker.stats(Math.max(0, Math.min(3650, +c.query.days || 0)), c.req.headers.host));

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
          for (const l of ['ar', 'en']) { if (v[l] === null) delete cur[l]; else if (typeof v[l] === 'string') Object.assign(cur, M.normalizeSlot(k, { [l]: v[l] }, S.renderer.registry)[l] !== undefined ? { [l]: M.normalizeSlot(k, { [l]: v[l] }, S.renderer.registry)[l] } : {}); }
          if (Object.keys(cur).length) d.slots[k] = cur; else delete d.slots[k];
        } else d.slots[k] = M.normalizeSlot(k, v, S.renderer.registry);
      }
    }); return { ok: true, dirty: S.store.dirty() };
  });

  route('GET', '/api/admin/apps', 'content:read', () => { const d = D(), p = S.store.published(); return { apps: d.apps.map(a => Object.assign({}, a, { _state: appState(a, p.apps), _path: appBase(a), _docs: { privacy: !!d.docs[a.id + ':privacy'], terms: !!d.docs[a.id + ':terms'] } })) }; });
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
  crud('news', 'news', (b, old) => M.normalizeNews(b, old));
  crud('banner', 'banners', (b, old) => M.normalizeBanner(b, old));

  const DOCKEY = /^(privacy|terms|[a-z0-9-]+:(privacy|terms))$/;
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
    audit(c, 'publish', r.snapshot, changes); return { ok: true, snapshot: r.snapshot, publishedAt: S.store.published()._meta.publishedAt };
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
  route('GET', '/api/admin/backup', 'users:manage', c => { audit(c, 'backup.export', 'content'); return { exportedAt: new Date().toISOString(), published: S.store.published(), draft: S.store.draft() }; });

  // ---------------- uploads ----------------
  route('POST', '/api/admin/upload', 'content:write', async c => {
    let r; try { r = await uploads.receive(c.req, { dir: S.uploadDir, filename: c.query.filename, kind: c.query.kind, limits: S.limits }); } catch (e) { if (e instanceof uploads.UploadError) throw new HttpError(e.status, e.message); throw e; }
    audit(c, 'upload', r.name, [{ p: 'size', b: '', a: String(r.size) }, { p: 'sha256', b: '', a: r.sha256.slice(0, 16) }]);
    return { ok: true, url: r.url, name: r.name, size: r.size, sha256: r.sha256, type: r.type };
  }, { raw: true });
  const usedUrls = () => { const s = JSON.stringify(D()) + JSON.stringify(S.store.published()); return u => s.includes(u); };
  route('GET', '/api/admin/uploads', 'content:read', () => {
    const used = usedUrls(); let files = []; try { files = fs.readdirSync(S.uploadDir).filter(f => !f.startsWith('.')); } catch (e) { /* empty */ }
    return { items: files.map(f => { const st = fs.statSync(path.join(S.uploadDir, f)); return { name: f, url: '/uploads/' + f, size: st.size, ts: st.mtimeMs, used: used('/uploads/' + f) }; }).sort((a, b) => b.ts - a.ts) };
  });
  route('DELETE', '/api/admin/uploads/:name', 'content:write', c => {
    const n = c.params.name; if (!/^[a-z0-9]{8}-[a-z0-9-]+\.[a-z0-9]{2,4}$/.test(n)) throw new HttpError(400, 'اسم غير صالح');
    if (usedUrls()('/uploads/' + n)) throw new HttpError(409, 'الملف مستخدم في المحتوى (مسودة أو منشور)');
    try { fs.unlinkSync(path.join(S.uploadDir, n)); } catch (e) { throw new HttpError(404, 'غير موجود'); } audit(c, 'upload.delete', n); return { ok: true };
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
  route('GET', '/api/admin/users', 'users:manage', () => ({ items: S.users.list().map(u => Object.assign(u, { sessions: S.sessions.countUser(u.id) })), roles: ROLES }));
  route('POST', '/api/admin/users', 'users:manage', async c => {
    let u; try { u = await S.users.create({ email: c.body.email, name: c.body.name, role: c.body.role, password: c.body.password }); } catch (e) { userErr(e); }
    audit(c, 'user.create', u.email, [{ p: 'role', b: '', a: u.role }]); return { ok: true, user: pub(u) };
  });
  route('PUT', '/api/admin/users/:id', 'users:manage', c => {
    let r; try { r = S.users.update(c.params.id, { role: c.body.role, disabled: c.body.disabled, name: c.body.name }); } catch (e) { userErr(e); }
    if (r.after.disabled) S.sessions.destroyUser(c.params.id);
    audit(c, 'user.update', r.after.email, diff(r.before, r.after)); return { ok: true, user: r.after };
  });
  route('POST', '/api/admin/users/:id/reset-password', 'users:manage', async c => {
    let u; try { u = await S.users.resetPassword(c.params.id, String(c.body.password || '')); } catch (e) { userErr(e); }
    const n = S.sessions.destroyUser(u.id); audit(c, 'user.reset-password', u.email, [{ p: 'sessions_closed', b: '', a: String(n) }]); return { ok: true };
  });
  route('POST', '/api/admin/users/:id/logout', 'users:manage', c => { const u = S.users.byId(c.params.id); if (!u) throw new HttpError(404, 'غير موجود'); const n = S.sessions.destroyUser(u.id); audit(c, 'user.logout', u.email, [{ p: 'sessions_closed', b: '', a: String(n) }]); return { ok: true, closed: n }; });
  return R;
}
module.exports = { buildRoutes, ALL_PERMS };

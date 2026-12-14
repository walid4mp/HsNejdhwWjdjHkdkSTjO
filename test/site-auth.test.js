'use strict';
// Admin authentication, sessions, CSRF and role permissions — against the REAL server over HTTP.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { OWNER, start, owner } = require('./helpers');

const boot = async (t, opts) => { const srv = await start(opts); t.after(async () => { await srv.close(); srv.cleanup(); }); return srv; };
const mkUser = async (srv, o, { email, role, password = 'Tr0ub4dor&3-long' }) => {
  const r = await o.post('/api/admin/users', { email, name: role, role, password }); assert.equal(r.status, 200, r.text);
  const c = srv.client(); const l = await c.login(email, password); assert.equal(l.status, 200, l.text); return c;
};

test('first run without ADMIN_* variables: setup is reported and nobody can sign in (there is no default password)', async t => {
  const srv = await boot(t, { noAdmin: true }); const c = srv.client();
  const h = await c.get('/api/admin/health');
  assert.equal(h.status, 200); assert.equal(h.json.server, 'whsto'); assert.equal(h.json.needsSetup, true); assert.ok(h.json.missing.includes('ADMIN_PASSWORD')); assert.equal(h.json.authed, false);
  const r = await c.login('admin@whsto.com', 'admin'); assert.equal(r.status, 503); assert.equal(r.json.code, 'no-admin');
  assert.equal(srv.S.users.count(), 0);
});

test('health is public and reports the session state; the owner is created once from the environment', async t => {
  const srv = await boot(t); const c = srv.client();
  let h = await c.get('/api/admin/health'); assert.equal(h.json.needsSetup, false); assert.equal(h.json.authed, false); assert.equal(h.json.dataWritable, true);
  assert.equal(srv.S.users.count(), 1);
  await c.login(); h = await c.get('/api/admin/health'); assert.equal(h.json.authed, true);
});

test('wrong passwords never create a session; the 5th failure locks sign-in (even for the right password)', async t => {
  const srv = await boot(t); const c = srv.client();
  for (let i = 0; i < 5; i++) { const r = await c.login(OWNER.email, 'wrong-password-' + i); assert.equal(r.status, 401); assert.deepEqual(r.setCookie, [], 'no cookie on failure'); assert.equal(r.json.code, 'invalid'); }
  const locked = await c.login(); assert.equal(locked.status, 429); assert.equal(locked.json.code, 'locked'); assert.ok(locked.json.retryAfter > 0 && locked.json.retryAfter <= 900);
  assert.deepEqual(locked.setCookie, []);
  const audit = fs.readFileSync(path.join(srv.dataDir, 'audit.jsonl'), 'utf8');
  assert.ok(audit.includes('login.failed') && audit.includes('login.locked'));
  assert.ok(!audit.includes('wrong-password'), 'attempted passwords are never logged');
});

test('unknown e-mail and wrong password give the same answer (no account enumeration)', async t => {
  const srv = await boot(t); const c = srv.client();
  const a = await c.login('nobody@example.test', 'whatever-password-1'), b = await c.login(OWNER.email, 'whatever-password-1');
  assert.equal(a.status, 401); assert.equal(b.status, 401); assert.equal(a.json.error, b.json.error);
});

test('session cookie: HttpOnly, SameSite=Strict; the raw session id is never stored on the server', async t => {
  const srv = await boot(t); const c = srv.client(); const r = await c.login();
  assert.equal(r.status, 200);
  const sc = r.setCookie.find(x => x.startsWith('wsid=')); assert.ok(sc);
  assert.match(sc, /; HttpOnly/); assert.match(sc, /; SameSite=Strict/); assert.match(sc, /; Path=\//); assert.match(sc, /Max-Age=\d+/); assert.doesNotMatch(sc, /; Secure/, 'plain http in development');
  srv.S.sessions.flush();
  const stored = fs.readFileSync(path.join(srv.dataDir, 'sessions.json'), 'utf8'); const sid = c.cookie.slice('wsid='.length);
  assert.ok(sid.length >= 32); assert.ok(!stored.includes(sid), 'sessions.json must hold only a hash of the session id');
  assert.equal(r.json.user.email, OWNER.email); assert.ok(!JSON.stringify(r.json).match(/scrypt|salt|hash/i));
});

test('in production behind HTTPS the cookie is Secure and HSTS is sent', async t => {
  const srv = await boot(t, { env: { NODE_ENV: 'production' } }); const c = srv.client();
  const r = await c.raw('POST', '/api/admin/login', { body: OWNER, headers: { 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '203.0.113.9' } });
  assert.equal(r.status, 200); assert.match(r.setCookie.find(x => x.startsWith('wsid=')), /; Secure/);
  assert.match(r.headers.get('strict-transport-security') || '', /max-age=31536000/);
  const p = await c.raw('GET', '/', { headers: { 'X-Forwarded-Proto': 'https' } }); assert.match(p.headers.get('strict-transport-security') || '', /max-age/);
});

test('deny by default: every admin route except health, login and its second step answers 401 without a session', async t => {
  const srv = await boot(t); const anon = srv.client(); const routes = srv.app.routes;
  const open = routes.filter(r => r.perm === null).map(r => r.method + ' ' + r.pattern).sort();
  assert.deepEqual(open, ['GET /api/admin/health', 'POST /api/admin/login', 'POST /api/admin/login/2fa'], 'only these routes may be reachable anonymously');
  let n = 0;
  for (const r of routes) {
    if (r.perm === null) continue; n++;
    const p = r.pattern.replace(/:\w+/g, 'x'); const body = r.method === 'GET' || r.method === 'DELETE' ? undefined : r.raw ? undefined : {};
    const res = await anon.raw(r.method, p, { body, rawBody: r.raw ? Buffer.alloc(16) : undefined });
    assert.equal(res.status, 401, r.method + ' ' + r.pattern + ' answered ' + res.status);
  }
  assert.ok(n >= 40, 'expected the full route table, got ' + n);
});

test('CSRF and origin checks protect every state-changing request', async t => {
  const srv = await boot(t); const c = await owner(srv); const other = await owner(srv);
  const body = { contact: { email: 'csrf@example.test' } };
  let r = await c.put('/api/admin/site', body, { headers: { 'X-CSRF-Token': '' } }); assert.equal(r.status, 403); assert.equal(r.json.code, 'csrf');
  r = await c.put('/api/admin/site', body, { headers: { 'X-CSRF-Token': 'x'.repeat(43) } }); assert.equal(r.status, 403); assert.equal(r.json.code, 'csrf');
  r = await c.put('/api/admin/site', body, { headers: { 'X-CSRF-Token': other.csrf } }); assert.equal(r.status, 403, 'a token from another session is useless'); assert.equal(r.json.code, 'csrf');
  r = await c.put('/api/admin/site', body, { origin: 'https://evil.example' }); assert.equal(r.status, 403, 'cross-site origin is refused');
  assert.notEqual(srv.S.store.draft().site.contact.email, 'csrf@example.test', 'nothing was written by the refused requests');
  r = await c.put('/api/admin/site', body); assert.equal(r.status, 200);
  assert.equal(srv.S.store.draft().site.contact.email, 'csrf@example.test');
});

test('roles: super_admin / admin / editor / analyst / viewer get exactly their permissions (least privilege)', async t => {
  const srv = await boot(t); const o = await owner(srv);
  const ad = await mkUser(srv, o, { email: 'admin@example.test', role: 'admin' });
  const ed = await mkUser(srv, o, { email: 'editor@example.test', role: 'editor' });
  const an = await mkUser(srv, o, { email: 'analyst@example.test', role: 'analyst' });
  const vw = await mkUser(srv, o, { email: 'viewer@example.test', role: 'viewer' });
  const st = async (c, m, p, b) => (await c.raw(m, p, b === undefined ? {} : { body: b })).status;
  // admin: everything operational, but no backup export and no storage self-test (super admin only)
  for (const [m, p] of [['GET', '/api/admin/users'], ['GET', '/api/admin/audit'], ['GET', '/api/admin/messages'], ['GET', '/api/admin/security'], ['GET', '/api/admin/stats/export.csv']]) assert.equal(await st(ad, m, p), 200, 'admin may ' + m + ' ' + p);
  assert.equal(await st(ad, 'GET', '/api/admin/backup'), 403); assert.equal(await st(ad, 'POST', '/api/admin/storage/test', {}), 403);
  // editor: content + publish + media + stats; no messages (personal data), no users, no audit, no export, no deploy
  assert.equal(await st(ed, 'GET', '/api/admin/content'), 200); assert.equal(await st(ed, 'PUT', '/api/admin/site', { contact: { email: 'e@example.test' } }), 200);
  assert.equal(await st(ed, 'GET', '/api/admin/stats'), 200);
  for (const [m, p] of [['GET', '/api/admin/users'], ['GET', '/api/admin/audit'], ['GET', '/api/admin/backup'], ['GET', '/api/admin/messages'], ['POST', '/api/admin/versions/x/restore'], ['GET', '/api/admin/stats/export.csv'], ['POST', '/api/admin/deploy']]) assert.equal(await st(ed, m, p, m === 'POST' ? {} : undefined), 403, 'editor must not ' + m + ' ' + p);
  // analyst: read content and statistics, export statistics; change nothing
  assert.equal(await st(an, 'GET', '/api/admin/stats'), 200); assert.equal(await st(an, 'GET', '/api/admin/stats/export.csv'), 200); assert.equal(await st(an, 'GET', '/api/admin/content'), 200);
  for (const [m, p, b] of [['PUT', '/api/admin/site', { contact: { email: 'a@example.test' } }], ['POST', '/api/admin/publish', { confirm: true }], ['GET', '/api/admin/messages'], ['POST', '/api/admin/upload']]) assert.equal(await st(an, m, p, b), 403, 'analyst must not ' + m + ' ' + p);
  // viewer: read only, no export
  assert.equal(await st(vw, 'GET', '/api/admin/content'), 200); assert.equal(await st(vw, 'GET', '/api/admin/stats'), 200);
  for (const [m, p, b] of [['GET', '/api/admin/stats/export.csv'], ['PUT', '/api/admin/site', { contact: { email: 'v@example.test' } }], ['POST', '/api/admin/publish', { confirm: true }], ['GET', '/api/admin/users'], ['DELETE', '/api/admin/messages/x'], ['POST', '/api/admin/upload']]) assert.equal(await st(vw, m, p, b), 403, 'viewer must not ' + m + ' ' + p);
  // the super admin sees the denied attempts in the audit log
  const a = await o.get('/api/admin/audit'); assert.equal(a.status, 200);
  const denied = a.json.items.filter(e => e.action === 'denied'); assert.ok(denied.length >= 5); assert.ok(denied.some(e => e.email === 'viewer@example.test'));
  // nobody promotes themselves, and an admin cannot create, promote or touch a super admin (or another admin)
  const ids = Object.fromEntries((await o.get('/api/admin/users')).json.items.map(u => [u.email, u.id]));
  assert.equal(await st(ed, 'PUT', '/api/admin/users/' + ids['editor@example.test'], { role: 'super_admin' }), 403);
  assert.equal(await st(ad, 'PUT', '/api/admin/users/' + ids['admin@example.test'], { role: 'super_admin' }), 403, 'no self-escalation');
  assert.equal(await st(ad, 'POST', '/api/admin/users', { email: 'x@example.test', name: 'x', role: 'super_admin', password: 'Tr0ub4dor&3-long' }), 403);
  assert.equal(await st(ad, 'POST', '/api/admin/users', { email: 'y@example.test', name: 'y', role: 'admin', password: 'Tr0ub4dor&3-long' }), 403, 'only roles below one\'s own');
  assert.equal(await st(ad, 'PUT', '/api/admin/users/' + ids['viewer@example.test'], { role: 'admin' }), 403);
  assert.equal(await st(ad, 'PUT', '/api/admin/users/' + ids[OWNER.email], { disabled: true }), 403, 'an admin cannot disable a super admin');
  assert.equal(await st(ad, 'POST', '/api/admin/users/' + ids[OWNER.email] + '/reset-password', { password: 'Hijack-Passw0rd-1' }), 403);
  assert.equal(await st(ad, 'PUT', '/api/admin/users/' + ids['viewer@example.test'], { role: 'analyst' }), 200, 'but may manage roles below');
  assert.equal(await st(ad, 'POST', '/api/admin/users', { email: 'z@example.test', name: 'z', role: 'editor', password: 'Tr0ub4dor&3-long' }), 200);
});

test('changing a password ends the other sessions; disabling a user ends theirs at once', async t => {
  const srv = await boot(t); const o = await owner(srv);
  const e1 = await mkUser(srv, o, { email: 'e@example.test', role: 'editor' });
  const e2 = srv.client(); assert.equal((await e2.login('e@example.test', 'Tr0ub4dor&3-long')).status, 200);
  assert.equal((await e2.get('/api/admin/me')).status, 200);
  const ch = await e1.post('/api/admin/account/password', { old: 'Tr0ub4dor&3-long', new: 'N3w-Passw0rd!-longer' }); assert.equal(ch.status, 200); assert.equal(ch.json.closed, 1);
  assert.equal((await e2.get('/api/admin/me')).status, 401, 'the other device is signed out'); assert.equal((await e1.get('/api/admin/me')).status, 200, 'the current one stays');
  assert.equal((await srv.client().login('e@example.test', 'Tr0ub4dor&3-long')).status, 401, 'the old password is dead');
  assert.equal((await srv.client().login('e@example.test', 'N3w-Passw0rd!-longer')).status, 200);
  const bad = await e1.post('/api/admin/account/password', { old: 'wrong-old-password', new: 'Another-Passw0rd!-1' }); assert.equal(bad.status, 403); assert.equal(bad.json.code, 'bad-password');
  const weak = await e1.post('/api/admin/account/password', { old: 'N3w-Passw0rd!-longer', new: 'short' }); assert.equal(weak.status, 400, 'the new password must satisfy the policy too');
  const id = (await o.get('/api/admin/users')).json.items.find(u => u.email === 'e@example.test').id;
  assert.equal((await o.put('/api/admin/users/' + id, { disabled: true })).status, 200);
  assert.equal((await e1.get('/api/admin/me')).status, 401, 'a disabled account is cut off immediately');
  assert.equal((await srv.client().login('e@example.test', 'N3w-Passw0rd!-longer')).status, 401, 'and cannot sign in again');
});

test('password policy, last-super-admin protection, no self-change, logout, logout-all, no secrets in responses or files', async t => {
  const srv = await boot(t); const o = await owner(srv);
  const mk = (email, password) => o.post('/api/admin/users', { email, name: 'x', role: 'editor', password });
  assert.equal((await mk('a@example.test', 'short')).status, 400, 'shorter than 10 characters');
  assert.equal((await mk('same@example.test', 'same@example.test')).status, 400, 'password equal to the e-mail');
  assert.equal((await mk('not-an-email', 'Tr0ub4dor&3-long')).status, 400);
  assert.equal((await mk('ok@example.test', 'Tr0ub4dor&3-long')).status, 200);
  assert.equal((await mk('ok@example.test', 'Tr0ub4dor&3-long')).status, 409, 'duplicate e-mail');
  assert.equal((await o.post('/api/admin/users', { email: 'god@example.test', name: 'x', role: 'god', password: 'Tr0ub4dor&3-long' })).status, 400, 'unknown role');
  const list = await o.get('/api/admin/users'); const self = list.json.items.find(u => u.email === OWNER.email);
  const demote = await o.put('/api/admin/users/' + self.id, { role: 'editor' }); assert.equal(demote.status, 403, 'nobody changes their own role'); assert.equal(demote.json.code, 'self');
  assert.equal((await o.put('/api/admin/users/' + self.id, { disabled: true })).status, 403, 'nor disables themselves');
  assert.throws(() => srv.S.users.update(self.id, { role: 'editor' }), /Super Admin/, 'the last super admin can never be downgraded');
  assert.ok(!/scrypt|salt|hash|Tr0ub4dor/i.test(list.text), 'the user list exposes no credentials');
  srv.S.sessions.flush();
  for (const f of ['users.json', 'audit.jsonl', 'sessions.json']) assert.ok(!fs.readFileSync(path.join(srv.dataDir, f), 'utf8').includes('Tr0ub4dor&3-long') && !fs.readFileSync(path.join(srv.dataDir, f), 'utf8').includes(OWNER.password), f + ' must never contain a plaintext password');
  assert.equal((await o.post('/api/admin/logout')).status, 200); assert.equal((await o.get('/api/admin/me')).status, 401);
  const a = await owner(srv), b = await owner(srv);
  assert.equal((await a.post('/api/admin/logout-all')).status, 200); assert.equal((await b.get('/api/admin/me')).status, 401, 'logout-all ends every session of the user');
});

test('sessions survive a restart; a new process still checks them', async t => {
  const srv = await start(); const c = await owner(srv); const cookie = c.cookie;
  await srv.close();
  const again = await start({ dataDir: srv.dataDir }); t.after(async () => { await again.close(); srv.cleanup(); });
  const c2 = again.client(); c2.cookie = cookie; const me = await c2.get('/api/admin/me'); assert.equal(me.status, 200); assert.equal(me.json.user.email, OWNER.email);
  assert.equal(again.S.users.count(), 1, 'the owner is not re-created');
});

test('forgotten owner password: ADMIN_RESET_TOKEN resets it once and ends old sessions', async t => {
  const srv = await start(); const c = await owner(srv); await srv.close();
  const env = { ADMIN_EMAIL: OWNER.email, ADMIN_PASSWORD: 'brand-new-passw0rd!', ADMIN_RESET_TOKEN: 'reset-1' };
  const again = await start({ dataDir: srv.dataDir, env }); t.after(async () => { await again.close(); srv.cleanup(); });
  assert.equal((await again.client().login(OWNER.email, OWNER.password)).status, 401, 'the old password stopped working');
  assert.equal((await again.client().login(OWNER.email, env.ADMIN_PASSWORD)).status, 200);
  const stale = again.client(); stale.cookie = c.cookie; assert.equal((await stale.get('/api/admin/me')).status, 401, 'sessions from before the reset are closed');
  // the same token never applies twice: a later password change from the panel survives a restart with the same variables
  const c3 = await again.client(); await c3.login(OWNER.email, env.ADMIN_PASSWORD);
  assert.equal((await c3.post('/api/admin/account/password', { old: env.ADMIN_PASSWORD, new: 'changed-later-passw0rd!' })).status, 200); await again.close();
  const third = await start({ dataDir: srv.dataDir, env }); t.after(() => third.close());
  assert.equal((await third.client().login(OWNER.email, 'changed-later-passw0rd!')).status, 200);
});

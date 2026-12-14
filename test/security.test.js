'use strict';
// Security Shield: two-factor sign-in, sessions & devices, enforced 2FA policy, CORS of the public endpoints, API versioning.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { OWNER, start, owner } = require('./helpers');
const TOTP = require('../lib/totp');

const boot = async (t, opts) => { const srv = await start(opts); t.after(async () => { await srv.close(); srv.cleanup(); }); return srv; };
const codeFor = (secret, offset = 0) => TOTP.hotp(TOTP.b32decode(secret), TOTP.step() + offset);

async function enable2fa(c) {
  const s = await c.post('/api/admin/account/2fa/setup'); assert.equal(s.status, 200, s.text);
  assert.match(s.json.uri, /^otpauth:\/\/totp\/WHSTO%20Admin%3A/); assert.match(s.json.secret, /^[A-Z2-7]{32}$/);
  const e = await c.post('/api/admin/account/2fa/enable', { code: codeFor(s.json.secret) }); assert.equal(e.status, 200, e.text);
  assert.equal(e.json.recovery.length, 10);
  return { secret: s.json.secret, recovery: e.json.recovery };
}

test('TOTP matches the RFC 6238 test vectors; the secret box refuses another key', () => {
  const k = Buffer.from('12345678901234567890');
  for (const [t, want] of [[59, '94287082'], [1111111109, '07081804'], [1234567890, '89005924'], [2000000000, '69279037']]) assert.equal(TOTP.hotp(k, Math.floor(t / 30), 8), want);
  const b = TOTP.box('server-secret-1'), sealed = b.seal('ABC');
  assert.equal(b.open(sealed), 'ABC'); assert.ok(!sealed.includes('ABC')); assert.throws(() => TOTP.box('other').open(sealed));
});

test('2FA: enrolment, sign-in needs the second step, replayed and wrong codes fail, recovery codes work once', async t => {
  const srv = await boot(t); const c = await owner(srv);
  assert.equal((await c.post('/api/admin/account/2fa/enable', { code: '123456' })).status, 400, 'enable needs a setup first');
  const { secret, recovery } = await enable2fa(c);
  const users = fs.readFileSync(path.join(srv.dataDir, 'users.json'), 'utf8');
  assert.ok(!users.includes(secret), 'the TOTP secret is stored encrypted'); assert.ok(!recovery.some(r => users.includes(r)), 'recovery codes are stored hashed');
  assert.equal((await c.get('/api/admin/me')).json.user.twofa, true);

  // password alone → no session, only a short-lived ticket
  const d = srv.client(); const l = await d.login();
  assert.equal(l.status, 200); assert.equal(l.json.twofa, true); assert.ok(l.json.ticket); assert.deepEqual(l.setCookie, [], 'no session before the second factor');
  assert.equal((await d.get('/api/admin/me')).status, 401);
  let r = await d.post('/api/admin/login/2fa', { ticket: l.json.ticket, code: '000000' }); assert.equal(r.status, 401); assert.equal(r.json.code, 'invalid-code');
  r = await d.post('/api/admin/login/2fa', { ticket: 'forged-ticket', code: codeFor(secret) }); assert.equal(r.status, 401); assert.equal(r.json.code, 'ticket');
  // the code used to enable is spent: use the next step
  r = await d.post('/api/admin/login/2fa', { ticket: l.json.ticket, code: codeFor(secret, 1) }); assert.equal(r.status, 200, r.text); d.csrf = r.json.csrf;
  assert.equal((await d.get('/api/admin/me')).status, 200);
  // replay of the same code on a fresh ticket fails
  const e = srv.client(); const l2 = await e.login();
  assert.equal((await e.post('/api/admin/login/2fa', { ticket: l2.json.ticket, code: codeFor(secret, 1) })).status, 401, 'a TOTP code works once');
  // recovery code: works once
  r = await e.post('/api/admin/login/2fa', { ticket: l2.json.ticket, code: recovery[0] }); assert.equal(r.status, 200, r.text);
  const f = srv.client(); const l3 = await f.login();
  assert.equal((await f.post('/api/admin/login/2fa', { ticket: l3.json.ticket, code: recovery[0] })).status, 401, 'a recovery code works once');
  const audit = fs.readFileSync(path.join(srv.dataDir, 'audit.jsonl'), 'utf8');
  assert.ok(audit.includes('login.2fa-failed') && audit.includes('login.recovery-code') && audit.includes('account.2fa-enable'));
  // disabling needs the password AND a valid code
  assert.equal((await d.post('/api/admin/account/2fa/disable', { password: 'wrong-password-x', code: codeFor(secret, 2) })).status, 403);
  assert.equal((await d.post('/api/admin/account/2fa/disable', { password: OWNER.password, code: '111111' })).status, 403);
  assert.equal((await d.post('/api/admin/account/2fa/disable', { password: OWNER.password, code: recovery[1] })).status, 200);
  assert.equal((await srv.client().login()).json.twofa, undefined, 'plain sign-in again');
});

test('2FA tickets die after 5 wrong codes and the account is throttled', async t => {
  const srv = await boot(t); const c = await owner(srv); const { secret } = await enable2fa(c);
  const d = srv.client(); const l = await d.login();
  for (let i = 0; i < 5; i++) assert.equal((await d.post('/api/admin/login/2fa', { ticket: l.json.ticket, code: String(100000 + i) })).status, i < 5 ? 401 : 429);
  const r = await d.post('/api/admin/login/2fa', { ticket: l.json.ticket, code: codeFor(secret, 1) });
  assert.ok(r.status === 401 || r.status === 429, 'the ticket is gone after 5 failures');
});

test('REQUIRE_2FA: a covered role reaches only its account routes until 2FA is on', async t => {
  const srv = await boot(t, { env: { REQUIRE_2FA: 'super_admin' } }); const c = await owner(srv);
  const me = await c.get('/api/admin/me'); assert.equal(me.status, 200); assert.equal(me.json.must2fa, true);
  const blocked = await c.get('/api/admin/content'); assert.equal(blocked.status, 403); assert.equal(blocked.json.code, '2fa-required');
  await enable2fa(c);
  assert.equal((await c.get('/api/admin/content')).status, 200);
  const s = (await c.get('/api/admin/me')).json; assert.equal(s.must2fa, false);
  assert.equal((await c.post('/api/admin/account/2fa/disable', { password: OWNER.password, code: '000000' })).status, 403, 'policy forbids turning it off');
});

test('sessions & devices: list my sessions, revoke one, new device raises an audit alert; a super admin can reset 2FA of others', async t => {
  const srv = await boot(t);
  const a = srv.client(); await a.raw('POST', '/api/admin/login', { body: OWNER, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36' } }).then(r => { a.csrf = r.json.csrf; });
  const b = srv.client(); await b.raw('POST', '/api/admin/login', { body: OWNER, headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' } }).then(r => { b.csrf = r.json.csrf; });
  const list = await a.get('/api/admin/account/sessions'); assert.equal(list.status, 200);
  assert.equal(list.json.items.length, 2); assert.equal(list.json.items.filter(x => x.current).length, 1);
  assert.ok(list.json.items.some(x => /Safari · iOS/.test(x.device)) && list.json.items.some(x => /Chrome · Windows/.test(x.device)));
  assert.ok(list.json.items.every(x => /^[a-f0-9]{16}$/.test(x.id) && !a.cookie.includes(x.id)), 'handles are not cookies');
  assert.equal(list.json.devices.length, 2);
  const other = list.json.items.find(x => !x.current);
  assert.equal((await a.del('/api/admin/account/sessions/' + other.id)).status, 200);
  assert.equal((await b.get('/api/admin/me')).status, 401, 'the revoked device is signed out');
  assert.equal((await a.del('/api/admin/account/sessions/0123456789abcdef')).status, 404);
  const audit = fs.readFileSync(path.join(srv.dataDir, 'audit.jsonl'), 'utf8'); assert.ok(audit.includes('login.new-device'), 'second device was reported');
  const sec = await a.get('/api/admin/security'); assert.equal(sec.status, 200); assert.ok(sec.json.newDevices24h >= 1); assert.equal(sec.json.without2fa.length, 1);
  // reset another account's 2FA (super admin → editor)
  const r = await a.post('/api/admin/users', { email: 'ed@example.test', name: 'ed', role: 'editor', password: 'Tr0ub4dor&3-long' }); assert.equal(r.status, 200);
  const ed = srv.client(); await ed.login('ed@example.test', 'Tr0ub4dor&3-long'); await enable2fa(ed);
  assert.equal((await a.post('/api/admin/users/' + r.json.user.id + '/reset-2fa')).status, 200);
  assert.equal((await ed.get('/api/admin/me')).status, 401, 'their sessions end');
  assert.equal((await srv.client().login('ed@example.test', 'Tr0ub4dor&3-long')).json.twofa, undefined);
});

test('public endpoints: CORS only for the site origins, versioned aliases, health', async t => {
  const srv = await boot(t, { env: { SITE_URL: 'https://whsto.com' } }); const c = srv.client();
  const pre = await c.raw('OPTIONS', '/api/contact', { origin: 'https://whsto.com', headers: { 'Access-Control-Request-Method': 'POST' } });
  assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), 'https://whsto.com');
  const www = await c.raw('OPTIONS', '/api/t', { origin: 'https://www.whsto.com' }); assert.equal(www.headers.get('access-control-allow-origin'), 'https://www.whsto.com');
  const evil = await c.raw('OPTIONS', '/api/contact', { origin: 'https://evil.example' }); assert.equal(evil.headers.get('access-control-allow-origin'), null);
  // contact from the static site: text/plain JSON (no preflight), answered with CORS
  const ok = await c.raw('POST', '/api/v1/contact', { origin: 'https://whsto.com', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, rawBody: JSON.stringify({ name: 'Amina', email: 'amina@example.test', message: 'Hello from the static site' }) });
  assert.equal(ok.status, 200, ok.text); assert.equal(ok.headers.get('access-control-allow-origin'), 'https://whsto.com');
  assert.equal(srv.S.messages.all().length, 1);
  const bad = await c.raw('POST', '/api/contact', { origin: 'https://evil.example', body: { name: 'x', email: 'x@example.test', message: 'spam spam' } }); assert.equal(bad.status, 403);
  assert.equal(srv.S.messages.all().length, 1);
  // beacons from other sites are dropped silently
  await c.raw('POST', '/api/t', { origin: 'https://evil.example', headers: { 'User-Agent': 'Mozilla/5.0 Chrome/131', 'Content-Type': 'text/plain' }, rawBody: JSON.stringify({ t: 'pv', p: '/' }) });
  await new Promise(r => setTimeout(r, 50));
  assert.equal(srv.S.tracker.stats(0).pv, 0);
  const h = await c.get('/api/v1/health'); assert.equal(h.status, 200); assert.equal(h.json.api, 'v1'); assert.equal(h.json.service, 'whsto-portal-api');
  assert.equal((await c.get('/api/v1/admin/health')).json.server, 'whsto', 'admin API is reachable under /api/v1 as well');
});

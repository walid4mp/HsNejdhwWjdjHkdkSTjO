'use strict';
// Shared helpers: start the REAL server (node:http, ephemeral port, temp DATA_DIR) and talk to it with a cookie/CSRF-aware client.
const fs = require('fs'), os = require('os'), path = require('path');
const { createApp } = require('../server.js');

const OWNER = { email: 'owner@example.test', password: 'correct-horse-battery' };
const QUIET = { log() {}, warn() {}, error() {} };

class Client {
  constructor(B) { this.B = B; this.cookie = ''; this.csrf = ''; }
  async raw(method, p, { body, headers, rawBody, origin = this.B } = {}) {
    const h = Object.assign({}, headers); if (origin) h.Origin = origin;
    if (this.cookie) h.Cookie = this.cookie; if (this.csrf && method !== 'GET' && !('X-CSRF-Token' in h)) h['X-CSRF-Token'] = this.csrf;
    let payload; if (rawBody !== undefined) payload = rawBody; else if (body !== undefined) { payload = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
    const r = await fetch(this.B + p, { method, headers: h, body: payload, redirect: 'manual' });
    const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
    for (const c of sc) { const kv = c.split(';')[0]; if (kv.startsWith('wsid=')) this.cookie = kv === 'wsid=' ? '' : kv; }
    const text = await r.text(); let json = null;
    if (text && /json/.test(r.headers.get('content-type') || '')) { try { json = JSON.parse(text); } catch (e) { /* not json */ } }
    return { status: r.status, headers: r.headers, text, json, setCookie: sc };
  }
  get(p, o) { return this.raw('GET', p, o); }
  post(p, body, o) { return this.raw('POST', p, Object.assign({ body: body === undefined ? {} : body }, o)); }
  put(p, body, o) { return this.raw('PUT', p, Object.assign({ body }, o)); }
  del(p, o) { return this.raw('DELETE', p, o); }
  async login(email = OWNER.email, password = OWNER.password) { const r = await this.post('/api/admin/login', { email, password }); if (r.status === 200) this.csrf = r.json.csrf; return r; }
}

async function start(opts = {}) {
  const dataDir = opts.dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'whsto-t-'));
  const env = Object.assign({ ADMIN_EMAIL: OWNER.email, ADMIN_PASSWORD: OWNER.password }, opts.env);
  if (opts.noAdmin) { delete env.ADMIN_EMAIL; delete env.ADMIN_PASSWORD; }
  const app = await createApp({ dataDir, env, log: QUIET });
  const port = await app.listen(0, '127.0.0.1'); const B = 'http://127.0.0.1:' + port;
  return { app, B, dataDir, S: app.S, client: () => new Client(B), close: () => app.close(), cleanup: () => fs.rmSync(dataDir, { recursive: true, force: true }) };
}
const owner = async srv => { const c = srv.client(); const r = await c.login(); if (r.status !== 200) throw new Error('owner login failed: ' + r.status + ' ' + r.text); return c; };

// 1x1 PNG, minimal JPEG / GIF / WebP headers, ZIP-with-manifest "APK": enough for the magic-byte sniffer
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), Buffer.from('JFIF\0'), Buffer.alloc(40, 1)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([40, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(40, 2)]);
const APK = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(30, 3), Buffer.from('AndroidManifest.xml'), Buffer.alloc(30, 4)]);
const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(60, 5)]);

module.exports = { OWNER, Client, start, owner, PNG, JPG, WEBP, APK, EXE };

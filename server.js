'use strict';
/**
 * WHSTO Portal API + admin panel — zero-dependency Node server (node:http only).
 *
 * Hybrid architecture: the public site is served as static files by GitHub Pages (whsto.com); this server is the "Portal API":
 *   /admin       : the admin panel, on the API's own origin (first-party, HttpOnly, SameSite=Strict cookies)
 *   /api/t, /api/contact (also /api/v1/…) : the only endpoints the static pages call, with CORS limited to the site's origins
 *   public pages : the same renderer also serves the site itself (preview, fallback hosting, and the source of the static export)
 *   /admin       : single-page admin panel (public/admin) talking to /api/admin/* — every route is deny-by-default:
 *                  session cookie -> user -> role permission -> CSRF token -> handler
 *   /preview/*   : the unpublished draft, visible only to signed-in editors
 *   /dl/<slug>   : counted download redirect / APK file
 *
 * Secrets (ADMIN_PASSWORD, SESSION_SECRET, …) only ever come from the environment; nothing secret is stored in the repo.
 */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { sha256, rid, clip } = require('./lib/util');
const H = require('./lib/http');
const { Store } = require('./lib/store');
const { Users, can } = require('./lib/users');
const { Sessions, LoginThrottle, RateLimiter } = require('./lib/auth');
const { Audit } = require('./lib/audit');
const { Tracker } = require('./lib/tracking');
const { Messages } = require('./lib/messages');
const { createRenderer, publicContact } = require('./lib/render');
const { buildRoutes } = require('./lib/admin-api');
const { legacyTransform } = require('./lib/legacy');
const { Deployer } = require('./lib/ghdeploy');
const R2 = require('./lib/r2');
const TOTP = require('./lib/totp');
const VERSION = require('./package.json').version;

const ROOT = __dirname;
const MB = 1048576;
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

function loadSecret(dataDir, env) {
  if (env.SESSION_SECRET && String(env.SESSION_SECRET).length >= 16) return String(env.SESSION_SECRET);
  const f = path.join(dataDir, 'secret.key');
  try { const s = fs.readFileSync(f, 'utf8').trim(); if (s.length >= 32) return s; } catch (e) { /* create below */ }
  const s = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(f, s, { mode: 0o600 }); return s;
}

async function createApp(opts = {}) {
  const env = opts.env || process.env;
  const log = opts.log || console;
  const prod = env.NODE_ENV === 'production' || !!env.RENDER;
  const dataDir = path.resolve(opts.dataDir || env.DATA_DIR || path.join(ROOT, 'data'));
  const uploadDir = path.join(dataDir, 'uploads');
  const publicDir = path.join(ROOT, 'public'), adminDir = path.join(publicDir, 'admin');
  fs.mkdirSync(uploadDir, { recursive: true });
  const origin = String(env.SITE_URL || 'https://whsto.com').replace(/\/+$/, '');
  const hops = Math.max(0, Number(env.TRUST_PROXY_HOPS != null ? env.TRUST_PROXY_HOPS : (prod ? 1 : 0)) || 0);
  const secret = loadSecret(dataDir, env);

  const S = {
    env, prod, dataDir, uploadDir, origin,
    limits: { image: Number(env.UPLOAD_MAX_IMAGE_MB || 10) * MB, video: Number(env.UPLOAD_MAX_VIDEO_MB || 150) * MB, apk: Number(env.UPLOAD_MAX_APK_MB || 200) * MB },
    store: new Store(dataDir, path.join(ROOT, 'seed', 'content.json'), { transformSeed: legacyTransform(dataDir, log) }),
    users: new Users(dataDir), sessions: new Sessions(dataDir), throttle: new LoginThrottle(), rate: new RateLimiter(),
    audit: new Audit(dataDir), tracker: new Tracker(dataDir, { retentionDays: env.ANALYTICS_RETENTION_DAYS }), messages: new Messages(dataDir),
    renderer: createRenderer({ origin }), fallbackEmail: '', box: TOTP.box(secret), r2: R2.fromEnv(env), version: VERSION,
    staticMode: String(env.STATIC_EXPORT || '') === '1',
    require2fa: String(env.REQUIRE_2FA || '').split(',').map(x => x.trim()).filter(Boolean)
  };
  S.deployer = new Deployer(S);
  // Origins allowed to call the public endpoints from the browser (the static site on GitHub Pages). Default: SITE_URL and its www twin.
  S.siteOrigins = new Set(String(env.PUBLIC_SITE_ORIGINS || '').split(',').map(x => x.trim().replace(/\/+$/, '')).filter(Boolean));
  if (!S.siteOrigins.size) { S.siteOrigins.add(origin); try { const u = new URL(origin); S.siteOrigins.add(u.protocol + '//' + (u.host.startsWith('www.') ? u.host.slice(4) : 'www.' + u.host)); } catch (e) { /* ignore */ } }
  S.fallbackEmail = String(((S.store.published().site || {}).contact || {}).email || '');
  await S.users.bootstrap(env, log, S.fallbackEmail);
  const reset = await S.users.applyEnvReset(env, log);
  if (reset) { S.sessions.destroyUser(reset.id); S.audit.log(reset, 'admin.env-reset', reset.email, [], ''); }
  const ROUTES = buildRoutes(S);

  // ------------------------------------------------------------------ helpers
  const csrfFor = sid => crypto.createHmac('sha256', secret).update('csrf|' + sid).digest('base64url');
  const clientIp = req => {
    const sock = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    if (!hops) return sock;
    const x = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
    return x.length ? x[Math.max(0, x.length - hops)].replace(/^::ffff:/, '') : sock;
  };
  const isHttps = req => !!req.socket.encrypted || (hops > 0 && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https');
  const sameOrigin = req => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch (e) { return false; } };
  const siteOrigin = req => { const o = String(req.headers.origin || ''); return o && S.siteOrigins.has(o) ? o : ''; };
  const corsFor = req => { const o = siteOrigin(req); return o ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } : { Vary: 'Origin' }; };

  const CSP_PUBLIC = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; media-src 'self' https:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";
  const CSP_ADMIN = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https: data: blob:; media-src 'self' https: blob:; font-src 'self'; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
  const baseHeaders = req => {
    const h = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Cross-Origin-Opener-Policy': 'same-origin' };
    if (prod && isHttps(req)) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
    return h;
  };
  const pageHeaders = (req, extra) => Object.assign(baseHeaders(req), { 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': CSP_PUBLIC }, extra);
  const adminHeaders = (req, extra) => Object.assign(baseHeaders(req), { 'X-Frame-Options': 'DENY', 'Content-Security-Policy': CSP_ADMIN, 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' }, extra);

  function sendHtml(req, res, status, html, extra) {
    const etag = 'W/"' + sha256(html).slice(0, 20) + '"';
    const headers = Object.assign(pageHeaders(req), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ETag: etag }, extra);
    if (status === 200 && req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
    if (req.method === 'HEAD') { res.writeHead(status, Object.assign({ 'Content-Length': Buffer.byteLength(html) }, headers)); return res.end(); }
    H.send(res, status, html, headers);
  }
  const redirect = (res, code, to, extra) => { res.writeHead(code, Object.assign({ Location: to, 'Content-Length': 0 }, extra)); res.end(); };
  const jsonErr = (res, status, msg, extra, headers) => H.json(res, status, Object.assign({ ok: false, error: msg }, extra), Object.assign({ 'Cache-Control': 'no-store' }, headers));

  function session(req) {
    const sid = H.cookies(req).wsid; if (!sid) return {};
    const s = S.sessions.get(sid); if (!s) return {};
    const user = S.users.byId(s.uid); if (!user || user.disabled) { S.sessions.destroy(sid); return {}; }
    return { sid, user };
  }
  const cookieAttrs = (req, maxAge) => 'Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + (prod && isHttps(req) ? '; Secure' : '');

  // ------------------------------------------------------------------ admin API
  async function adminApi(req, res, url, ip) {
    const method = req.method; let route = null, params = {}, pathMatched = false;
    for (const r of ROUTES) { const m = r.re.exec(url.pathname); if (!m) continue; pathMatched = true; if (r.method !== method) continue; route = r; try { r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); } catch (e) { return jsonErr(res, 400, 'مسار غير صالح'); } break; }
    if (!route) return jsonErr(res, pathMatched ? 405 : 404, pathMatched ? 'الطريقة غير مسموحة' : 'المسار غير موجود');
    const mutating = method !== 'GET' && method !== 'HEAD';
    if (mutating && !sameOrigin(req)) return jsonErr(res, 403, 'مصدر الطلب غير مسموح');
    let sid = null, user = null;
    if (route.perm !== null) {
      ({ sid, user } = session(req));
      if (!user) return jsonErr(res, 401, 'يلزم تسجيل الدخول', { code: 'auth' });
      if (route.perm !== 'any' && !can(user.role, route.perm)) { S.audit.log(user, 'denied', method + ' ' + route.pattern, [], ip); return jsonErr(res, 403, 'لا تملك صلاحية لهذا الإجراء', { code: 'forbidden' }); }
      // REQUIRE_2FA=super_admin,admin … : such accounts can only reach their own account/2FA routes until two-factor sign-in is on
      if (S.require2fa.includes(user.role) && !(user.totp && user.totp.on) && !route.no2fa) return jsonErr(res, 403, 'فعّل التحقق بخطوتين لحسابك أولًا', { code: '2fa-required' });
      if (mutating) { const t = String(req.headers['x-csrf-token'] || ''); const ok = t.length === csrfFor(sid).length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(csrfFor(sid))); if (!ok) return jsonErr(res, 403, 'رمز الحماية (CSRF) غير صالح، أعد تحميل الصفحة', { code: 'csrf' }); }
    } else ({ sid, user } = session(req));          // public routes never reject, but still learn who is calling (health: `authed`; login: rotates the old session)
    let body = {};
    if (mutating && !route.raw) body = await H.readJsonBody(req, 1 * MB);
    let setCookie = null;
    const c = {
      req, res, ip, user, sid, csrf: sid ? csrfFor(sid) : null, params, body, query: Object.fromEntries(url.searchParams),
      setSession(id) { if (sid) S.sessions.destroy(sid); if (id) { c.sid = id; c.csrf = csrfFor(id); setCookie = 'wsid=' + id + '; ' + cookieAttrs(req, Math.floor(S.sessions.maxMs / 1000)); } else { c.sid = null; c.csrf = null; setCookie = 'wsid=; ' + cookieAttrs(req, 0); } }
    };
    const out = await route.fn(c);
    if (out && out.__raw) return H.send(res, 200, out.body, Object.assign({ 'Cache-Control': 'no-store' }, baseHeaders(req), out.headers));
    H.json(res, 200, out === undefined ? { ok: true } : out, Object.assign({ 'Cache-Control': 'no-store' }, baseHeaders(req), setCookie ? { 'Set-Cookie': setCookie } : {}));
  }

  // ------------------------------------------------------------------ public endpoints
  async function beacon(req, res, ip) {
    const ua = String(req.headers['user-agent'] || ''); let body = '';
    const okOrigin = !req.headers.origin || sameOrigin(req) || !!siteOrigin(req);          // other sites cannot inject events
    try { if (okOrigin && S.rate.hit('t' + ip, 240, 60000) && !S.tracker.isBot(ua)) body = (await H.readBody(req, 4096)).toString('utf8'); else req.resume(); } catch (e) { body = ''; }
    res.writeHead(204, Object.assign(baseHeaders(req), corsFor(req))); res.end();
    try { if (body) S.tracker.fromBeacon(body, ua, ip, req.headers); } catch (e) { /* analytics never breaks the site */ }
  }
  async function contactForm(req, res, ip) {
    const cors = corsFor(req);
    if (!sameOrigin(req) && !siteOrigin(req)) return jsonErr(res, 403, 'Forbidden', {}, cors);
    const body = await H.readJsonBody(req, 16 * 1024);                                     // JSON sent as text/plain (no CORS preflight) or application/json
    if (body.website) return H.json(res, 200, { ok: true }, Object.assign(baseHeaders(req), cors));   // honeypot: pretend success, store nothing
    if (!S.rate.hit('c' + ip, 5, 10 * 60e3) || !S.rate.hit('c*', 200, 3600e3)) return jsonErr(res, 429, 'Too many messages, please try again later', {}, cors);
    const name = clip(body.name, 80).trim(), email = clip(body.email, 120).trim(), message = clip(body.message, 2000).trim();
    if (!name || !EMAIL.test(email) || message.length < 5) return jsonErr(res, 400, 'Please fill in your name, a valid e-mail and a message', {}, cors);
    S.messages.add({ name, email, message }, ip);
    H.json(res, 200, { ok: true }, Object.assign({ 'Cache-Control': 'no-store' }, baseHeaders(req), cors));
  }
  function download(req, res, slug) {
    const pub = S.store.published(); let key; try { key = decodeURIComponent(slug).toLowerCase(); } catch (e) { return null; }
    const app = (pub.apps || []).find(a => a.show !== false && a.show_download !== false && a.apk_url && (a.slug === key || a.id === key || (a.old_slugs || []).includes(key)));
    if (!app) return null;
    const ua = String(req.headers['user-agent'] || '');
    const resumed = /^bytes=[1-9]\d*-/.test(String(req.headers.range || ''));            // a resumed / ranged transfer is the same download, not a new one
    if (req.method === 'GET' && !resumed && !S.tracker.isBot(ua)) try { S.tracker.download(app.slug, clientIp(req), ua, req.headers, req.headers.referer); } catch (e) { /* never block a download */ }
    if (app.apk_url.startsWith('/uploads/')) {
      const f = H.safeJoin(uploadDir, app.apk_url.slice('/uploads/'.length));
      if (f && H.serveFile(req, res, f, { cache: 'no-cache', headers: Object.assign(baseHeaders(req), { 'Content-Security-Policy': "sandbox; default-src 'none'" }), attachment: app.slug + '.apk' })) return true;
      return null;
    }
    redirect(res, 302, app.apk_url, Object.assign({ 'Cache-Control': 'no-store' }, baseHeaders(req))); return true;
  }
  function legacyConfigJs() {                                  // compatibility for cached pages / external readers of the old config.js
    const p = S.store.published(), ct = publicContact(p); const stores = {}, status = {};
    for (const a of p.apps || []) { stores[a.slug] = { play: a.play_url || '', apk: a.apk_url && a.show_download !== false ? '/dl/' + a.slug : '' }; status[a.slug] = a.status || {}; }
    return 'window.WHSTO_CONFIG=' + JSON.stringify({ contact: { email: ct.email, whatsapp: ct.whatsapp, tiktok: ct.tiktok, instagram: ct.instagram, facebook: ct.facebook }, social: { tiktok: ct.tiktok, instagram: ct.instagram, facebook: ct.facebook, whatsapp: ct.whatsapp }, stores, status, stats: p.site.stats || [] }) + ';';
  }
  function manifest() {
    const p = S.store.published(), th = (p.site && p.site.theme) || {};
    return JSON.stringify({ name: 'WHSTO', short_name: 'WHSTO', description: 'Innovate • Create • Inspire', start_url: '/', lang: 'ar', dir: 'rtl', display: 'standalone', background_color: th.bg || '#090b16', theme_color: th.bg || '#090b16', icons: [{ src: '/assets/img/favicon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/assets/img/favicon-512.png', sizes: '512x512', type: 'image/png' }] }, null, 1);
  }
  const robots = () => 'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /preview/\nDisallow: /dl/\nSitemap: ' + origin + '/sitemap.xml\n';

  const withConnect = r => (r.connect ? { 'Content-Security-Policy': CSP_PUBLIC.replace("connect-src 'self'", "connect-src 'self' " + r.connect) } : {});
  function servePage(req, res, content, pathname, preview) {
    const hit = S.renderer.resolve(content, pathname, preview);
    if (hit && hit.type === 'redirect') return redirect(res, 301, (preview ? '/preview' : '') + hit.to, baseHeaders(req));
    const opts = S.staticMode ? { preview, apiBase: (content.site && content.site.api_url) || '', cspMeta: true } : { preview };
    const r = S.renderer.render(content, hit || { type: '404', lang: S.renderer.langOf(pathname) }, opts);
    sendHtml(req, res, r.status, r.html, Object.assign(withConnect(r), preview ? { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } : {}));
  }

  // ------------------------------------------------------------------ request handler
  async function handle(req, res) {
    const ip = clientIp(req);
    let url; try { url = new URL(req.url, 'http://x'); } catch (e) { return jsonErr(res, 400, 'Bad request'); }
    let pathname = url.pathname; if (pathname.includes('\0')) return jsonErr(res, 400, 'Bad request');
    const m = req.method;
    if (pathname.startsWith('/api/v1/')) { pathname = '/api/' + pathname.slice(8); url.pathname = pathname; }   // versioned API (v1 = current)

    if (pathname === '/health' || pathname === '/api/health') return H.json(res, 200, { ok: true, service: 'whsto-portal-api', version: VERSION, api: 'v1' }, Object.assign({ 'Cache-Control': 'no-store' }, baseHeaders(req)));
    if (pathname.startsWith('/api/admin/')) return adminApi(req, res, url, ip);
    if ((pathname === '/api/t' || pathname === '/api/contact') && m === 'OPTIONS') { res.writeHead(204, Object.assign(baseHeaders(req), corsFor(req))); return res.end(); }
    if (pathname === '/api/t' && m === 'POST') return beacon(req, res, ip);
    if (pathname === '/api/contact' && m === 'POST') return contactForm(req, res, ip);
    if (pathname === '/api/public/site-contact') {
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
      if (m === 'OPTIONS') { res.writeHead(204, Object.assign({}, cors, baseHeaders(req))); return res.end(); }
      if (m === 'GET' || m === 'HEAD') return H.json(res, 200, Object.assign({ ok: true }, publicContact(S.store.published())), Object.assign({ 'Cache-Control': 'public, max-age=60' }, cors, baseHeaders(req)));
    }
    if (pathname.startsWith('/api/')) return jsonErr(res, 404, 'Not found');
    if (m !== 'GET' && m !== 'HEAD') return jsonErr(res, 405, 'Method not allowed');

    // admin SPA + its assets
    if (pathname === '/admin' || pathname === '/admin/') { if (H.serveFile(req, res, path.join(adminDir, 'index.html'), { cache: 'no-store', headers: adminHeaders(req) })) return; return jsonErr(res, 404, 'admin UI missing'); }
    if (pathname.startsWith('/admin/')) {
      const f = H.safeJoin(adminDir, pathname.slice(7)); if (f && H.serveFile(req, res, f, { cache: 'no-cache', headers: adminHeaders(req, { 'Cache-Control': 'no-cache' }) })) return;
      return sendHtml(req, res, 404, '<!doctype html><meta charset="utf-8"><title>404</title><p>404</p>');
    }
    // draft preview (signed-in editors only)
    if (pathname === '/preview' || pathname.startsWith('/preview/')) {
      const { user } = session(req);
      if (!user || !can(user.role, 'content:read')) return redirect(res, 302, '/admin/', { 'Cache-Control': 'no-store' });
      return servePage(req, res, S.store.draft(), pathname.slice(8) || '/', true);
    }
    if (pathname.startsWith('/dl/')) { if (download(req, res, pathname.slice(4).replace(/\/+$/, ''))) return; return servePage(req, res, S.store.published(), '/__missing__/', false); }
    if (pathname.startsWith('/uploads/')) {
      const f = H.safeJoin(uploadDir, pathname.slice(9)); const ext = path.extname(pathname).toLowerCase();
      if (f && H.serveFile(req, res, f, { cache: 'public, max-age=2592000', headers: Object.assign(baseHeaders(req), { 'Content-Security-Policy': "sandbox; default-src 'none'" }), attachment: ext === '.apk' ? path.basename(f) : '' })) return;
      return servePage(req, res, S.store.published(), '/__missing__/', false);
    }
    if (pathname === '/sitemap.xml') return H.send(res, 200, S.renderer.sitemap(S.store.published()), Object.assign({ 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-cache' }, baseHeaders(req)));
    if (pathname === '/robots.txt') return H.send(res, 200, robots(), Object.assign({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' }, baseHeaders(req)));
    if (pathname === '/site.webmanifest') return H.send(res, 200, manifest(), Object.assign({ 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' }, baseHeaders(req)));
    if (pathname === '/js/config.js') return H.send(res, 200, legacyConfigJs(), Object.assign({ 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' }, baseHeaders(req)));
    if (/^\/(assets|css|js)\//.test(pathname) || pathname === '/favicon.ico') {
      const f = H.safeJoin(publicDir, pathname);
      if (f && H.serveFile(req, res, f, { cache: 'public, max-age=86400', headers: baseHeaders(req) })) return;
      return servePage(req, res, S.store.published(), '/__missing__/', false);
    }
    servePage(req, res, S.store.published(), pathname, false);
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(e => {
      // 4xx from any validation error, and any status a handler chose on purpose with HttpError (e.g. 503 "no admin configured"); everything else is a real 500
      const status = e && e.status >= 400 && (e.status < 500 || (e instanceof H.HttpError && e.status < 600)) ? e.status : 500;
      if (status === 500) log.error('[whsto] ' + req.method + ' ' + String(req.url).slice(0, 120) + ' -> ' + (e && e.stack || e));
      if (res.headersSent) return res.destroy();
      if (String(req.url).startsWith('/api/')) return jsonErr(res, status, status === 500 ? 'خطأ داخلي في الخادم' : e.message, e.extra);
      sendHtml(req, res, status, '<!doctype html><meta charset="utf-8"><title>' + status + '</title><p>' + status + '</p>');
    });
  });
  server.requestTimeout = 30 * 60e3; server.headersTimeout = 65e3; server.keepAliveTimeout = 65e3;
  const flush = () => { try { S.sessions.flush(); } catch (e) { /* ignore */ } };
  return {
    S, server, routes: ROUTES,
    listen: (port = Number(env.PORT) || 3000, host = '0.0.0.0') => new Promise(r => server.listen(port, host, () => r(server.address().port))),
    close: () => new Promise(r => { flush(); server.close(() => r()); server.closeAllConnections && server.closeAllConnections(); })
  };
}

module.exports = { createApp };

if (require.main === module) {
  process.on('unhandledRejection', e => console.error('[whsto] unhandled rejection', e));
  process.on('uncaughtException', e => { console.error('[whsto] uncaught exception', e); process.exit(1); });
  createApp().then(async app => {
    const port = await app.listen();
    console.log('[whsto] site is up on :' + port + ' (data: ' + app.S.dataDir + ')');
    const stop = () => app.close().then(() => process.exit(0)); process.on('SIGTERM', stop); process.on('SIGINT', stop);
  }).catch(e => { console.error('[whsto] failed to start', e); process.exit(1); });
}

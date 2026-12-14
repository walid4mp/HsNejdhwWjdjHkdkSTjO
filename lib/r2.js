'use strict';
/**
 * Optional Cloudflare R2 (S3-compatible) media storage, zero dependencies: AWS Signature V4 written out by hand.
 * Enabled only when R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET and R2_PUBLIC_URL are all set on the server.
 * Keys never leave the server; the browser only ever sees the public URL of a file that an editor chose to publish.
 */
const crypto = require('crypto'), fs = require('fs'), https = require('https');

const hex = b => crypto.createHash('sha256').update(b).digest('hex');
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const amzDate = d => d.toISOString().replace(/[:-]|\.\d{3}/g, '');

/** AWS SigV4. Returns the Authorization header value (and the pieces, for tests). */
function sign({ method, host, path = '/', query = {}, headers = {}, payloadHash, date, region, service, accessKey, secretKey }) {
  const t = amzDate(date), d = t.slice(0, 8);
  const h = Object.assign({}, headers, { host, 'x-amz-date': t });
  const names = Object.keys(h).map(k => k.toLowerCase()).sort();
  const lower = {}; for (const k of Object.keys(h)) lower[k.toLowerCase()] = String(h[k]).trim().replace(/\s+/g, ' ');
  const canonHeaders = names.map(n => n + ':' + lower[n] + '\n').join(''), signed = names.join(';');
  const canonQuery = Object.keys(query).sort().map(k => enc(k) + '=' + enc(query[k])).join('&');
  const canonPath = path.split('/').map(enc).join('/');
  const creq = [method, canonPath, canonQuery, canonHeaders, signed, payloadHash].join('\n');
  const scope = [d, region, service, 'aws4_request'].join('/');
  const sts = ['AWS4-HMAC-SHA256', t, scope, hex(creq)].join('\n');
  const kSig = hmac(hmac(hmac(hmac('AWS4' + secretKey, d), region), service), 'aws4_request');
  const signature = crypto.createHmac('sha256', kSig).update(sts).digest('hex');
  return { authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signed}, Signature=${signature}`, signature, amzDate: t, canonical: creq };
}

function fromEnv(env) {
  const need = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_URL'];
  const missing = need.filter(k => !env[k]);
  if (missing.length === need.length) return { enabled: false, missing };
  if (missing.length) return { enabled: false, missing, partial: true };
  const host = env.R2_ENDPOINT_HOST || (env.R2_ACCOUNT_ID + '.r2.cloudflarestorage.com');
  const cfg = { enabled: true, host, bucket: env.R2_BUCKET, publicUrl: String(env.R2_PUBLIC_URL).replace(/\/+$/, ''), prefix: String(env.R2_PREFIX || 'site/').replace(/^\/+/, ''), accessKey: env.R2_ACCESS_KEY_ID, secretKey: env.R2_SECRET_ACCESS_KEY };
  return Object.assign(cfg, client(cfg));
}
function client(cfg) {
  function request(method, key, { body = null, file = null, size = 0, sha = null, type = '' } = {}) {
    return new Promise((resolve, reject) => {
      const p = '/' + cfg.bucket + '/' + key, payloadHash = sha || hex(body || '');
      const headers = { 'x-amz-content-sha256': payloadHash }; if (type) headers['content-type'] = type;
      const s = sign({ method, host: cfg.host, path: p, headers, payloadHash, date: new Date(), region: 'auto', service: 's3', accessKey: cfg.accessKey, secretKey: cfg.secretKey });
      const len = file ? size : body ? Buffer.byteLength(body) : 0;
      const req = https.request({ method, host: cfg.host, path: p.split('/').map(enc).join('/'), headers: Object.assign({}, headers, { 'x-amz-date': s.amzDate, authorization: s.authorization, 'content-length': len }), timeout: 120000 }, res => {
        const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8').slice(0, 2000) }));
      });
      req.on('timeout', () => req.destroy(new Error('R2 timeout'))); req.on('error', reject);
      if (file) fs.createReadStream(file).on('error', reject).pipe(req); else req.end(body || undefined);
    });
  }
  const keyFor = name => cfg.prefix + name;
  return {
    async put(name, file, { size, sha256, type }) { const r = await request('PUT', keyFor(name), { file, size, sha: sha256, type }); if (r.status !== 200) throw new Error('R2 PUT ' + r.status + ' ' + r.body.slice(0, 200)); return cfg.publicUrl + '/' + keyFor(name); },
    async del(name) { const r = await request('DELETE', keyFor(name)); return r.status === 204 || r.status === 200 || r.status === 404; },
    /** Real round trip: write, read back through the public URL, delete. Nothing is reported as working unless all three succeed. */
    async selfTest() {
      const name = '.whsto-selftest-' + crypto.randomBytes(4).toString('hex') + '.txt', body = 'whsto r2 self-test ' + new Date().toISOString(), out = { write: false, publicRead: false, delete: false };
      try {
        const w = await request('PUT', keyFor(name), { body, type: 'text/plain' }); out.write = w.status === 200; if (!out.write) out.error = 'PUT ' + w.status;
        if (out.write) { try { const r = await fetch(cfg.publicUrl + '/' + keyFor(name), { cache: 'no-store' }); out.publicRead = r.ok && (await r.text()) === body; if (!out.publicRead) out.error = 'public GET ' + r.status; } catch (e) { out.error = 'public GET ' + e.message; } }
        const d = await request('DELETE', keyFor(name)); out.delete = d.status === 204 || d.status === 200;
      } catch (e) { out.error = e.message; }
      out.ok = out.write && out.publicRead && out.delete; return out;
    }
  };
}
module.exports = { sign, fromEnv, amzDate };

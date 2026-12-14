'use strict';
// External integrations without the network: GitHub Pages publishing against an in-process GitHub API double,
// and the AWS SigV4 signer used for Cloudflare R2 against AWS's published test vectors.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { start, owner } = require('./helpers');
const { sign } = require('../lib/r2');
const { blobSha, MANIFEST } = require('../lib/ghdeploy');

test('R2: SigV4 signatures equal the AWS test-suite vectors (get-vanilla, get-vanilla-query-order-key-case)', () => {
  const base = { method: 'GET', host: 'example.amazonaws.com', path: '/', headers: {}, payloadHash: crypto.createHash('sha256').update('').digest('hex'), date: new Date('2015-08-30T12:36:00Z'), region: 'us-east-1', service: 'service', accessKey: 'AKIDEXAMPLE', secretKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY' };
  const a = sign(base);
  assert.equal(a.signature, '5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31');
  assert.equal(a.authorization, 'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31');
  assert.equal(sign(Object.assign({}, base, { query: { Param2: 'value2', Param1: 'value1' } })).signature, 'b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500');
});

test('R2: not configured → uploads stay local and the panel says which variables are missing (no secret values)', async t => {
  const srv = await start({ env: { R2_BUCKET: 'b' } }); t.after(async () => { await srv.close(); srv.cleanup(); });
  const o = await owner(srv); const s = await o.get('/api/admin/storage');
  assert.equal(s.status, 200); assert.equal(s.json.r2.enabled, false); assert.equal(s.json.r2.partial, true); assert.ok(s.json.r2.missing.includes('R2_SECRET_ACCESS_KEY'));
  assert.equal((await o.post('/api/admin/storage/test')).status, 503);
});

/** Minimal in-memory GitHub Git Data API (only what the deployer uses). */
function fakeGitHub(token) {
  const blobs = new Map(), trees = new Map(), commits = new Map(); const calls = [];
  const put = (map, obj) => { const id = crypto.randomBytes(20).toString('hex'); map.set(id, obj); return id; };
  const seed = new Map([['CNAME', 'whsto.com\n'], ['server.js', '// source code, must survive deploys\n'], ['old-page/index.html', 'stale']]);
  const t0 = new Map(); for (const [p, c] of seed) { const b = Buffer.from(c); const sha = blobSha(b); blobs.set(sha, b); t0.set(p, sha); }
  const man = Buffer.from(JSON.stringify({ files: ['old-page/index.html'] })); blobs.set(blobSha(man), man); t0.set(MANIFEST, blobSha(man));
  let head = put(commits, { tree: put(trees, t0), parents: [] });
  const srv = http.createServer((req, res) => {
    let body = ''; req.on('data', c => { body += c; }); req.on('end', () => {
      const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.headers.authorization !== 'Bearer ' + token) return send(401, { message: 'Bad credentials' });
      const u = new URL(req.url, 'http://x'), p = u.pathname.replace('/repos/acme/site', ''), j = body ? JSON.parse(body) : null; calls.push(req.method + ' ' + p);
      let m;
      if (req.method === 'GET' && p === '/git/ref/heads/main') return send(200, { object: { sha: head } });
      if (req.method === 'GET' && (m = /^\/git\/commits\/(\w+)$/.exec(p))) return send(200, { sha: m[1], tree: { sha: commits.get(m[1]).tree } });
      if (req.method === 'GET' && (m = /^\/git\/trees\/(\w+)$/.exec(p))) return send(200, { truncated: false, tree: [...trees.get(m[1])].map(([path, sha]) => ({ path, sha, type: 'blob', mode: '100644' })) });
      if (req.method === 'GET' && (m = /^\/git\/blobs\/(\w+)$/.exec(p))) return send(200, { content: blobs.get(m[1]).toString('base64'), encoding: 'base64' });
      if (req.method === 'POST' && p === '/git/blobs') { const b = Buffer.from(j.content, 'base64'), sha = blobSha(b); blobs.set(sha, b); return send(201, { sha }); }
      if (req.method === 'POST' && p === '/git/trees') { const t = new Map(trees.get(j.base_tree)); for (const e of j.tree) { if (e.sha === null) t.delete(e.path); else t.set(e.path, e.sha); } return send(201, { sha: put(trees, t) }); }
      if (req.method === 'POST' && p === '/git/commits') return send(201, { sha: put(commits, { tree: j.tree, parents: j.parents, message: j.message }) });
      if (req.method === 'PATCH' && p === '/git/refs/heads/main') { if (j.force !== false) return send(422, { message: 'force not allowed in test' }); head = j.sha; return send(200, { object: { sha: head } }); }
      send(404, { message: 'Not Found' });
    });
  });
  return { srv, calls, files: () => { const t = trees.get(commits.get(head).tree); return new Map([...t].map(([p, sha]) => [p, blobs.get(sha)])); }, head: () => head, commit: () => commits.get(head) };
}

test('GitHub Pages: publish commits only exported files on top of the branch, removes stale ones, skips unchanged ones, never leaks the token', async t => {
  const TOKEN = 'ghp_test_' + crypto.randomBytes(8).toString('hex');
  const gh = fakeGitHub(TOKEN); await new Promise(r => gh.srv.listen(0, '127.0.0.1', r)); t.after(() => gh.srv.close());
  const srv = await start({ env: { GITHUB_TOKEN: TOKEN, GITHUB_REPO: 'acme/site', GITHUB_API_URL: 'http://127.0.0.1:' + gh.srv.address().port } });
  t.after(async () => { await srv.close(); srv.cleanup(); });
  const o = await owner(srv);
  let st = await o.get('/api/admin/deploy'); assert.equal(st.json.enabled, true); assert.equal(st.json.repo, 'acme/site'); assert.ok(!st.text.includes(TOKEN));
  assert.equal((await o.post('/api/admin/deploy', {})).status, 400, 'needs confirmation');
  // publish a content change, then deploy
  assert.equal((await o.put('/api/admin/site', { api_url: 'https://api.whsto.example' })).status, 200);
  assert.equal((await o.post('/api/admin/publish', { confirm: true })).status, 200);
  const r = await o.post('/api/admin/deploy', { confirm: true }); assert.equal(r.status, 200, r.text);
  assert.equal(r.json.changed, true); assert.ok(r.json.uploaded > 50, 'first deploy uploads the site'); assert.equal(r.json.deleted, 1);
  const files = gh.files();
  assert.equal(files.get('CNAME').toString(), 'whsto.com\n', 'CNAME kept'); assert.ok(files.has('server.js'), 'source code kept'); assert.ok(!files.has('old-page/index.html'), 'stale exported page removed');
  for (const f of ['index.html', 'en/index.html', 'fr/apps/index.html', 'tikboz/privacy/index.html', 'sitemap.xml', '404.html', 'admin/index.html', 'css/style.css', 'js/main.js', MANIFEST, 'seed/content.json']) assert.ok(files.has(f), 'deployed: ' + f);
  const home = files.get('index.html').toString();
  assert.match(home, /<meta name="whsto-api" content="https:\/\/api\.whsto\.example">/, 'static pages call the Portal API'); assert.match(home, /http-equiv="Content-Security-Policy"[^>]*connect-src 'self' https:\/\/api\.whsto\.example/);
  assert.match(files.get('admin/index.html').toString(), /url=https:\/\/api\.whsto\.example\/admin\//, '/admin forwards to the panel on the API');
  assert.equal(JSON.parse(files.get('seed/content.json')).site.api_url, 'https://api.whsto.example', 'the repository seed follows the published content'); assert.equal(JSON.parse(files.get('seed/content.json'))._meta, undefined);
  assert.doesNotMatch(gh.commit().message, /@/, 'no e-mail address in the public commit message');
  // nothing changed → nothing committed
  const head = gh.head(); const again = await o.post('/api/admin/deploy', { confirm: true });
  assert.equal(again.status, 200); assert.equal(again.json.changed, false); assert.equal(gh.head(), head);
  st = await o.get('/api/admin/deploy'); assert.equal(st.json.last.ok, true); assert.equal(st.json.last.changed, false);
  const onDisk = fs.readFileSync(path.join(srv.dataDir, 'deploy.json'), 'utf8') + fs.readFileSync(path.join(srv.dataDir, 'audit.jsonl'), 'utf8');
  assert.ok(!onDisk.includes(TOKEN), 'the token is never written to disk');
  // wrong token → clear failure, no partial commit
  srv.S.deployer.cfg.token = 'ghp_wrong'; const bad = await o.post('/api/admin/deploy', { confirm: true });
  assert.equal(bad.status, 502); assert.match(bad.json.error, /401/); assert.ok(!bad.text.includes('ghp_wrong')); assert.equal(gh.head(), head);
});

test('GitHub Pages: not configured → the panel shows what is missing; editors cannot deploy', async t => {
  const srv = await start(); t.after(async () => { await srv.close(); srv.cleanup(); });
  const o = await owner(srv);
  const st = await o.get('/api/admin/deploy'); assert.equal(st.json.enabled, false); assert.deepEqual(st.json.missing, ['GITHUB_REPO', 'GITHUB_TOKEN']);
  const r = await o.post('/api/admin/deploy', { confirm: true }); assert.equal(r.status, 503);
});

'use strict';
/**
 * "Publish to GitHub Pages" — the admin's publish button commits the rendered static site to the repository GitHub Pages serves.
 *
 *  · Uses the GitHub Git Data API (blobs → tree → commit → ref) with a server-side token (GITHUB_TOKEN, contents:write on ONE repo).
 *    The token never reaches the browser and is never written to disk or logs.
 *  · Only files produced by the exporter are touched (+ seed/content.json, so the repository stays self-consistent); everything else
 *    in the branch (source code, CNAME…) is kept by building the new tree on top of the current one.
 *  · Files that disappeared since the previous export are removed, using the manifest .whsto-export.json kept in the branch.
 *  · Unchanged files are skipped by comparing git blob hashes, so a publish usually uploads only a few pages.
 *  · Never force-pushes: the ref update fails if someone else pushed meanwhile, and nothing is half-written.
 *  · One deploy at a time; the last result is kept in DATA_DIR/deploy.json for the panel.
 */
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { readJson, writeJson } = require('./util');

const MANIFEST = '.whsto-export.json';
const MAX_FILE = 95 * 1048576;                 // GitHub rejects blobs over 100 MB: bigger uploads belong in R2
const blobSha = buf => crypto.createHash('sha1').update('blob ' + buf.length + '\0').update(buf).digest('hex');

function config(env) {
  const repo = String(env.GITHUB_REPO || '').trim(), token = String(env.GITHUB_TOKEN || '').trim();
  const missing = []; if (!repo) missing.push('GITHUB_REPO'); if (!token) missing.push('GITHUB_TOKEN');
  if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo)) missing.push('GITHUB_REPO (owner/name)');
  return { enabled: !missing.length, missing, repo, branch: String(env.GITHUB_BRANCH || 'main').trim(), api: String(env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, ''), token, auto: String(env.GITHUB_AUTO_DEPLOY || '') === '1' };
}

function api(cfg) {
  return async function gh(method, p, body) {
    const r = await fetch(cfg.api + '/repos/' + cfg.repo + p, {
      method, signal: AbortSignal.timeout(60000),
      headers: { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'whsto-portal', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await r.text(); let j = null; try { j = text ? JSON.parse(text) : null; } catch (e) { /* not json */ }
    if (!r.ok) { const e = new Error('GitHub ' + method + ' ' + p.split('?')[0] + ' → ' + r.status + (j && j.message ? ' (' + j.message + ')' : '')); e.status = r.status; throw e; }
    return j;
  };
}
function walk(dir, base = dir, out = []) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, base, out); else out.push(path.relative(base, p).split(path.sep).join('/')); } return out; }

class Deployer {
  constructor(S) { this.S = S; this.cfg = config(S.env); this.file = path.join(S.dataDir, 'deploy.json'); this.running = null; }
  status() { const last = readJson(this.file, null); return { enabled: this.cfg.enabled, missing: this.cfg.missing, repo: this.cfg.enabled ? this.cfg.repo : '', branch: this.cfg.branch, auto: this.cfg.auto, running: !!this.running, last }; }
  /** Start a deploy (or join the running one). Returns the promise of the result. */
  run(by) {
    if (!this.cfg.enabled) return Promise.reject(Object.assign(new Error('النشر إلى GitHub Pages غير مُعدّ على الخادم: ' + this.cfg.missing.join(', ')), { status: 503 }));
    if (this.running) return this.running;
    const started = Date.now();
    this.running = this._run(by).then(r => Object.assign(r, { ok: true }), e => ({ ok: false, error: String(e.message || e).replace(this.cfg.token, '***') }))
      .then(r => { const rec = Object.assign({ at: started, ms: Date.now() - started, by: by || '' }, r); try { writeJson(this.file, rec); } catch (e) { /* ignore */ } this.running = null; return rec; });
    return this.running;
  }
  async _run(by) {
    const { exportStatic } = require('../scripts/export-static');           // lazy: the exporter itself boots a private server instance
    const gh = api(this.cfg), S = this.S;
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'whsto-deploy-'));
    try {
      const written = await exportStatic({ out, data: S.dataDir, siteUrl: S.origin });
      const files = new Map(); const skipped = [];
      for (const rel of written) { const buf = fs.readFileSync(path.join(out, rel)); if (buf.length > MAX_FILE) { skipped.push(rel); continue; } files.set(rel, buf); }
      // the repository seed follows the published content, so a fresh export of the repo equals what is live
      const pub = JSON.parse(JSON.stringify(S.store.published())); delete pub._meta;
      files.set('seed/content.json', Buffer.from(JSON.stringify(pub, null, 1) + '\n'));
      const manifest = [...files.keys()].filter(f => f !== 'seed/content.json').sort();
      files.set(MANIFEST, Buffer.from(JSON.stringify({ generator: 'whsto-portal', files: manifest }, null, 1) + '\n'));

      const ref = await gh('GET', '/git/ref/heads/' + encodeURIComponent(this.cfg.branch));
      const head = ref.object.sha, commit = await gh('GET', '/git/commits/' + head);
      const tree = await gh('GET', '/git/trees/' + commit.tree.sha + '?recursive=1');
      if (tree.truncated) throw new Error('شجرة المستودع كبيرة جدًا لقراءتها دفعة واحدة');
      const have = new Map(tree.tree.filter(t => t.type === 'blob').map(t => [t.path, t]));
      let previous = [];
      if (have.has(MANIFEST)) { try { const b = await gh('GET', '/git/blobs/' + have.get(MANIFEST).sha); previous = JSON.parse(Buffer.from(b.content, 'base64').toString('utf8')).files || []; } catch (e) { previous = []; } }

      const entries = []; let uploaded = 0;
      for (const [rel, buf] of files) {
        const sha = blobSha(buf), cur = have.get(rel);
        if (cur && cur.sha === sha) continue;
        const b = await gh('POST', '/git/blobs', { content: buf.toString('base64'), encoding: 'base64' });
        entries.push({ path: rel, mode: '100644', type: 'blob', sha: b.sha }); uploaded++;
      }
      const deleted = previous.filter(f => !files.has(f) && have.has(f) && !f.startsWith('seed/') && f !== 'CNAME');
      for (const f of deleted) entries.push({ path: f, mode: '100644', type: 'blob', sha: null });
      if (!entries.length) return { changed: false, commit: head, files: files.size, uploaded: 0, deleted: 0, skipped };

      const t = await gh('POST', '/git/trees', { base_tree: commit.tree.sha, tree: entries });
      const c = await gh('POST', '/git/commits', { message: 'Publish site from WHSTO admin' + (by ? ' (' + by + ')' : '') + '\n\n' + uploaded + ' file(s) updated, ' + deleted.length + ' removed.', tree: t.sha, parents: [head] });
      await gh('PATCH', '/git/refs/heads/' + encodeURIComponent(this.cfg.branch), { sha: c.sha, force: false });
      return { changed: true, commit: c.sha, files: files.size, uploaded, deleted: deleted.length, skipped };
    } finally { fs.rmSync(out, { recursive: true, force: true }); }
  }
  /** Latest GitHub Pages build (needs "Pages: read" on the token; reported as unknown otherwise). */
  async pagesBuild() {
    if (!this.cfg.enabled) return { known: false };
    try { const b = await api(this.cfg)('GET', '/pages/builds/latest'); return { known: true, status: b.status, commit: b.commit, updated: b.updated_at, error: b.error && b.error.message }; }
    catch (e) { return { known: false, error: e.status === 403 || e.status === 404 ? 'no-permission' : e.message.replace(this.cfg.token, '***') }; }
  }
}
module.exports = { Deployer, config, blobSha, MANIFEST, walk };

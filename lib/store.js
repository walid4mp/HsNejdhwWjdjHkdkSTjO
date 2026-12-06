'use strict';
// Draft / published content with snapshots. Files in DATA_DIR/content: draft.json, published.json, versions/*.json
const fs = require('fs'), path = require('path');
const { atomicWrite, writeJson, readJson, rid } = require('./util');
const { stable } = require('./model');

const KEEP = 30;
const clone = o => JSON.parse(JSON.stringify(o));
const strip = c => { const x = clone(c); delete x._meta; return x; };

class Store {
  // opts.transformSeed(seed) may return a modified seed (used once, to import a legacy content.json)
  constructor(dataDir, seedFile, opts = {}) {
    this.dir = path.join(dataDir, 'content'); this.vdir = path.join(this.dir, 'versions');
    fs.mkdirSync(this.vdir, { recursive: true });
    this.fd = path.join(this.dir, 'draft.json'); this.fp = path.join(this.dir, 'published.json');
    let pub = readJson(this.fp, null), dr = readJson(this.fd, null);
    if (!pub) {
      let seed = readJson(seedFile, null); if (!seed) throw new Error('seed/content.json missing');
      if (opts.transformSeed) seed = opts.transformSeed(seed) || seed;
      seed._meta = { rev: 0, updatedAt: Date.now(), publishedAt: Date.now(), publishedBy: 'system' };
      pub = seed; writeJson(this.fp, pub); if (!dr) { dr = clone(pub); writeJson(this.fd, dr); }
    }
    if (!dr) { dr = clone(pub); writeJson(this.fd, dr); }
    this._pub = pub; this._dr = dr;
  }
  published() { return this._pub; }          // read-only for callers
  draft() { return this._dr; }
  dirty() { return stable(strip(this._dr)) !== stable(strip(this._pub)); }
  // mutate a clone of the draft; mutator may throw (nothing is saved then). Returns {before, after}
  edit(mutator, by) {
    const next = clone(this._dr), before = clone(this._dr);
    mutator(next);
    next._meta = Object.assign({}, next._meta, { rev: ((this._dr._meta || {}).rev || 0) + 1, updatedAt: Date.now(), updatedBy: by || '' });
    writeJson(this.fd, next); this._dr = next; return { before, after: next };
  }
  discard(by) {
    const next = clone(this._pub); next._meta = Object.assign({}, next._meta, { rev: ((this._dr._meta || {}).rev || 0) + 1, updatedAt: Date.now(), updatedBy: by || '' });
    writeJson(this.fd, next); this._dr = next;
  }
  _snapshot(note, by) {
    const id = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 17) + '-' + rid(2);
    const snap = { id, ts: Date.now(), by: by || '', note: note || '', content: this._pub };
    writeJson(path.join(this.vdir, id + '.json'), snap);
    const all = fs.readdirSync(this.vdir).filter(f => f.endsWith('.json')).sort();
    for (const f of all.slice(0, Math.max(0, all.length - KEEP))) fs.unlinkSync(path.join(this.vdir, f));
    return id;
  }
  publish(by) {
    if (!this.dirty()) return { changed: false };
    const snapshot = this._snapshot('before-publish', by);
    const next = clone(this._dr); next._meta = Object.assign({}, next._meta, { publishedAt: Date.now(), publishedBy: by || '' });
    atomicWrite(this.fp, JSON.stringify(next, null, 1));   // atomic replace of published.json
    this._pub = next; this._dr = clone(next); writeJson(this.fd, this._dr);
    return { changed: true, snapshot };
  }
  versions() {
    return fs.readdirSync(this.vdir).filter(f => f.endsWith('.json')).sort().reverse().map(f => {
      const s = readJson(path.join(this.vdir, f), null); if (!s) return null;
      return { id: s.id, ts: s.ts, by: s.by, note: s.note, apps: (s.content.apps || []).length, publishedAt: (s.content._meta || {}).publishedAt };
    }).filter(Boolean);
  }
  restore(id, by) {
    if (!/^[\w-]{6,40}$/.test(id)) return null;
    const s = readJson(path.join(this.vdir, id + '.json'), null); if (!s) return null;
    const snapshot = this._snapshot('before-restore ' + id, by);
    const next = clone(s.content); next._meta = Object.assign({}, next._meta, { rev: ((this._dr._meta || {}).rev || 0) + 1, publishedAt: Date.now(), publishedBy: by || '', restoredFrom: id });
    atomicWrite(this.fp, JSON.stringify(next, null, 1)); this._pub = next; this._dr = clone(next); writeJson(this.fd, this._dr);
    return { snapshot };
  }
}
module.exports = { Store, clone };

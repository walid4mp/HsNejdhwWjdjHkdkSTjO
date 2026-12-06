'use strict';
// Contact-form messages in DATA_DIR/messages.jsonl (no e-mail provider / API keys on this server).
const fs = require('fs'), path = require('path');
const { atomicWrite, readJsonl, rid, clip, truncIp } = require('./util');

class Messages {
  constructor(dataDir) { this.file = path.join(dataDir, 'messages.jsonl'); }
  all() { return readJsonl(this.file); }
  add({ name, email, message }, ip) {
    const m = { id: 'm-' + rid(5), ts: Date.now(), name: clip(name, 80), email: clip(email, 120), message: clip(message, 2000), read: false, ipt: truncIp(ip) };
    fs.appendFileSync(this.file, JSON.stringify(m) + '\n'); return m;
  }
  list({ unread, limit = 200 } = {}) { return this.all().reverse().filter(m => !unread || !m.read).slice(0, limit); }
  _rewrite(a) { atomicWrite(this.file, a.map(m => JSON.stringify(m)).join('\n') + (a.length ? '\n' : '')); }
  setRead(id, read) { const a = this.all(); const m = a.find(x => x.id === id); if (!m) return null; m.read = !!read; this._rewrite(a); return m; }
  remove(id) { const a = this.all(); const m = a.find(x => x.id === id); if (!m) return null; this._rewrite(a.filter(x => x.id !== id)); return m; }
  unread() { return this.all().filter(m => !m.read).length; }
}
module.exports = { Messages };

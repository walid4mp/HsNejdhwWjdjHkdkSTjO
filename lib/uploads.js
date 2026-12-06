'use strict';
// Streaming upload receiver: size limit, extension AND magic-byte validation, safe random names, SHA-256.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { rid } = require('./util');

class UploadError extends Error { constructor(m, status = 400) { super(m); this.status = status; } }
const EXT = { jpg: 'jpg', jpeg: 'jpg', png: 'png', gif: 'gif', webp: 'webp', mp4: 'mp4', m4v: 'mp4', webm: 'webm', apk: 'apk' };
const KIND = { image: ['jpg', 'png', 'gif', 'webp'], video: ['mp4', 'webm'], apk: ['apk'] };
const MIME = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', apk: 'application/vnd.android.package-archive' };

function sniff(head, tail, size) {
  const h = head;
  if (h.length >= 3 && h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return 'jpg';
  if (h.length >= 8 && h.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (h.length >= 6 && /^GIF8[79]a$/.test(h.slice(0, 6).toString('latin1'))) return 'gif';
  if (h.length >= 12 && h.slice(0, 4).toString('latin1') === 'RIFF' && h.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (h.length >= 12 && h.slice(4, 8).toString('latin1') === 'ftyp') return 'mp4';
  if (h.length >= 4 && h[0] === 0x1a && h[1] === 0x45 && h[2] === 0xdf && h[3] === 0xa3) return 'webm';
  if (h.length >= 4 && h[0] === 0x50 && h[1] === 0x4b && h[2] === 0x03 && h[3] === 0x04) {
    const man = Buffer.from('AndroidManifest.xml'); if (head.includes(man) || tail.includes(man)) return 'apk';
    return 'zip';
  }
  return null;
}
const safeBase = n => (String(n || '').replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'file');

// req: raw body stream. opts: {dir, filename, kind('image'|'video'|'apk'|'auto'), limits:{image,video,apk}}
function receive(req, opts) {
  return new Promise((resolve, reject) => {
    const name = String(opts.filename || ''), m = /\.([A-Za-z0-9]{2,5})$/.exec(name); const claimed = m ? EXT[m[1].toLowerCase()] : null;
    if (!claimed) return reject(new UploadError('امتداد الملف غير مسموح (صور jpg/png/webp/gif، فيديو mp4/webm، أو apk)'));
    const kind = opts.kind && opts.kind !== 'auto' ? opts.kind : (claimed === 'apk' ? 'apk' : KIND.video.includes(claimed) ? 'video' : 'image');
    if (!KIND[kind] || !KIND[kind].includes(claimed)) return reject(new UploadError('نوع الملف لا يناسب هذا الحقل'));
    const max = opts.limits[kind];
    const cl = Number(req.headers['content-length']); if (cl > max) return reject(new UploadError(`الملف أكبر من الحد المسموح (${Math.round(max / 1048576)} MB)`, 413));
    fs.mkdirSync(opts.dir, { recursive: true });
    const tmp = path.join(opts.dir, '.up-' + rid(6)); const ws = fs.createWriteStream(tmp, { flags: 'wx' }); const hash = crypto.createHash('sha256'); let size = 0, done = false;
    const fail = e => { if (done) return; done = true; ws.destroy(); fs.unlink(tmp, () => {}); reject(e); };
    req.on('data', c => { size += c.length; if (size > max) { req.unpipe(ws); fail(new UploadError(`الملف أكبر من الحد المسموح (${Math.round(max / 1048576)} MB)`, 413)); return; } hash.update(c); if (!ws.write(c)) { req.pause(); ws.once('drain', () => req.resume()); } });
    req.on('error', fail); req.on('aborted', () => fail(new UploadError('انقطع الرفع')));
    req.on('end', () => ws.end());
    ws.on('error', fail);
    ws.on('finish', () => {
      if (done) return;
      try {
        if (size < 12) throw new UploadError('الملف فارغ أو صغير جدًا');
        const fd = fs.openSync(tmp, 'r'); const head = Buffer.alloc(Math.min(size, 65536)); fs.readSync(fd, head, 0, head.length, 0);
        const tl = Math.min(size, 4 * 1048576), tail = Buffer.alloc(tl); fs.readSync(fd, tail, 0, tl, size - tl); fs.closeSync(fd);
        const real = sniff(head, tail, size);
        if (real !== claimed) throw new UploadError('محتوى الملف لا يطابق امتداده (فحص التوقيع الرقمي فشل)');
        const final = rid(4) + '-' + safeBase(name) + '.' + claimed;
        fs.renameSync(tmp, path.join(opts.dir, final)); done = true;
        resolve({ name: final, url: '/uploads/' + final, size, sha256: hash.digest('hex'), type: claimed, mime: MIME[claimed] });
      } catch (e) { fail(e); }
    });
  });
}
module.exports = { receive, sniff, UploadError, MIME, EXT };

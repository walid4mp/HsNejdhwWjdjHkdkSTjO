'use strict';
// Lists every Arabic string literal the admin panel can show (client views + static server messages) and the ones
// that still lack an English / French translation in public/admin/js/i18n.js.   node scripts/i18n-keys.js [--missing] [--json]
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const AR = /[\u0600-\u06FF]/;
const CLIENT = fs.readdirSync(path.join(ROOT, 'public/admin/js')).filter(f => f.endsWith('.js') && f !== 'i18n.js').map(f => 'public/admin/js/' + f);
const SERVER = ['server.js', 'lib/admin-api.js', 'lib/model.js', 'lib/users.js', 'lib/uploads.js', 'lib/http.js', 'lib/auth.js', 'lib/tracking.js'];
// literals that are Arabic on purpose in every language (names of languages, product words) or never shown to the admin
const KEEP = new Set(['العربية', 'محاولات كثيرة. أعد المحاولة بعد', 'دقيقة', '؟']);   // '؟' = unknown country marker, shown as «غير معروف»
// composite server messages are built as `${label}: ${reason}`; the client translates both halves (see A.tErr in core.js)
const norm = k => k.replace(/^:\s*/, '').replace(/\s*[:—-]\s*$/, '').trim();

function literals(src) {
  const out = []; const re = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g; let m;
  // strip comments first (keeps string positions irrelevant)
  src = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
  while ((m = re.exec(src))) { const raw = m[1] != null ? m[1] : m[2]; if (!AR.test(raw)) continue; try { out.push(vm.runInNewContext('"' + raw.replace(/\\'/g, "'").replace(/"/g, '\\"') + '"')); } catch (e) { out.push(raw); } }
  return out;
}
function allKeys() {
  const set = new Map();
  for (const f of CLIENT.concat(SERVER)) for (const s of literals(fs.readFileSync(path.join(ROOT, f), 'utf8'))) { const k = norm(s); if (k && !KEEP.has(k)) { if (!set.has(k)) set.set(k, []); if (!set.get(k).includes(f)) set.get(k).push(f); } }
  return set;
}
function loadTable() {
  const A = { TR: { en: {}, fr: {} } }; A.addTR = rows => rows.forEach(r => { A.TR.en[r[0]] = r[1]; A.TR.fr[r[0]] = r[2]; });
  for (const f of fs.readdirSync(path.join(ROOT, 'public/admin/js')).filter(x => /^i18n.*\.js$/.test(x)).sort()) vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public/admin/js', f), 'utf8'), { window: { A }, A });
  return A.TR;
}
module.exports = { allKeys, loadTable, literals };
if (require.main === module) {
  const keys = allKeys(); const TR = loadTable();
  const missing = [...keys.keys()].filter(k => !TR.en[k] || !TR.fr[k]);
  if (process.argv.includes('--json')) console.log(JSON.stringify([...keys.keys()], null, 1));
  else if (process.argv.includes('--missing')) { for (const k of missing) console.log(JSON.stringify(k)); console.error(missing.length + ' missing of ' + keys.size); }
  else console.log(keys.size + ' keys, ' + missing.length + ' missing translations');
}

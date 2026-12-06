'use strict';
// The admin panel ships in Arabic / English / French. Arabic text is the translation key, so every Arabic string
// the panel can show must have an English and a French row, with the same {placeholders}, and no Arabic leaking
// into the translated text. Run: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const { allKeys, loadTable } = require('../scripts/i18n-keys.js');
const AR = /[؀-ۿ]/;
const ph = s => (String(s).match(/\{\w+\}/g) || []).sort().join(',');

// collect the raw rows in file order (so duplicates are visible, which a merged table would hide)
function rawRows() {
  const rows = []; const A = { TR: { en: {}, fr: {} }, addTR: r => rows.push(...r) };
  for (const f of fs.readdirSync(path.join(ROOT, 'public/admin/js')).filter(x => /^i18n.*\.js$/.test(x)).sort())
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public/admin/js', f), 'utf8'), { window: { A }, A });
  return rows;
}

test('every Arabic string literal in the admin panel has an English and a French translation', () => {
  const TR = loadTable(); const missing = [...allKeys().keys()].filter(k => !TR.en[k] || !TR.fr[k]);
  assert.deepEqual(missing, [], 'untranslated: ' + missing.slice(0, 10).join(' | ') + (missing.length > 10 ? ' …(+' + (missing.length - 10) + ')' : ''));
});

test('translation rows are well-formed: no duplicates, same placeholders, no Arabic in en/fr', () => {
  const rows = rawRows(); assert.ok(rows.length > 600, 'expected the full table, got ' + rows.length);
  const seen = new Set();
  for (const r of rows) {
    assert.equal(r.length, 3, 'row must be [ar,en,fr]: ' + JSON.stringify(r));
    const [ar, en, fr] = r;
    assert.ok(AR.test(ar), 'key is not Arabic: ' + ar);
    assert.ok(!seen.has(ar), 'duplicate key: ' + ar); seen.add(ar);
    assert.ok(en && en.trim() && fr && fr.trim(), 'empty translation for: ' + ar);
    assert.ok(!AR.test(en) && !AR.test(fr), 'Arabic leaked into a translation of: ' + ar);
    assert.equal(ph(en), ph(ar), 'placeholders differ (en): ' + ar);
    assert.equal(ph(fr), ph(ar), 'placeholders differ (fr): ' + ar);
    assert.notEqual(en, ar); assert.notEqual(fr, ar);
  }
});

test('no Arabic word-run in the client or server sources escapes the table (catches concatenated / templated messages)', () => {
  const TR = loadTable(); const keys = [...allKeys().keys(), ...Object.keys(TR.en)];
  const files = fs.readdirSync(path.join(ROOT, 'public/admin/js')).filter(f => f.endsWith('.js') && !/^i18n/.test(f)).map(f => 'public/admin/js/' + f)
    .concat(['server.js', 'lib/admin-api.js', 'lib/model.js', 'lib/users.js', 'lib/uploads.js', 'lib/http.js', 'lib/auth.js', 'lib/tracking.js', 'lib/audit.js', 'lib/store.js']);
  const ALLOWED = new Set(['العربية']);   // the language's own name stays Arabic in every UI language
  const runRe = /[؀-ۿ][؀-ۿ ]*[؀-ۿ]|[؀-ۿ]/g; const bad = [];
  for (const f of files) {
    if (!fs.existsSync(path.join(ROOT, f))) continue;
    fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((ln, i) => {
      const code = ln.replace(/^\s*\/\/.*$/, '').replace(/^\s*\*.*$/, '').replace(/(\s)\/\/\s.*$/, '$1').replace(/\/\*.*?\*\//g, '');
      let m; runRe.lastIndex = 0;
      while ((m = runRe.exec(code))) { const run = m[0].trim(); if (run.length >= 2 && !ALLOWED.has(run) && !keys.some(k => k.includes(run))) bad.push(f + ':' + (i + 1) + ' «' + run + '»'); }
    });
  }
  assert.deepEqual(bad, []);
});

// ---- behaviour of A.t / A.tErr (core.js run in a DOM-less sandbox)
function sandbox(lang) {
  const store = { wadm_lang: lang };
  const win = { addEventListener() {}, scrollTo() {} };
  const ctx = { window: win, document: { documentElement: {}, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} }), getElementById: () => null, addEventListener() {}, removeEventListener() {} },
    localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } }, location: { hash: '' }, console, setTimeout, clearTimeout, URLSearchParams, Intl, Date, Math };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/admin/js/core.js'), 'utf8'), ctx);
  for (const f of fs.readdirSync(path.join(ROOT, 'public/admin/js')).filter(x => /^i18n.*\.js$/.test(x)).sort()) vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/admin/js', f), 'utf8'), ctx);
  return win.A;
}

test('A.t translates, fills {placeholders} and leaves Arabic untouched in Arabic mode', () => {
  const ar = sandbox('ar'), en = sandbox('en'), fr = sandbox('fr');
  assert.equal(ar.t('حفظ'), 'حفظ');
  assert.equal(en.t('حفظ'), 'Save'); assert.equal(fr.t('حفظ'), 'Enregistrer');
  assert.equal(en.t('أُنهيت {n} جلسة', { n: 3 }), '3 session(s) ended');
  assert.equal(fr.t('من {a} إلى {b}', { a: 'Google', b: '/apps/' }), 'De Google à /apps/');
  assert.equal(en.t('نص غير موجود في الجدول'), 'نص غير موجود في الجدول', 'unknown keys fall back to the key itself');
});

test('A.tErr translates exact server messages, numeric patterns and «label: reason» composites', () => {
  const en = sandbox('en'), fr = sandbox('fr'), ar = sandbox('ar');
  assert.equal(en.tErr('البريد أو كلمة المرور غير صحيحة'), 'Incorrect email or password');
  assert.equal(fr.tErr('يلزم تسجيل الدخول'), 'Connexion requise');
  assert.equal(en.tErr('الملف أكبر من الحد المسموح (50 MB)'), 'The file is larger than the allowed limit (50 MB)');
  assert.equal(fr.tErr('الملف أكبر من الحد المسموح (8 MB)'), 'Le fichier dépasse la limite autorisée (8 Mo)');
  assert.equal(en.tErr('الأيقونة: مطلوب'), 'Icon: Required');
  assert.equal(en.tErr('الأيقونة: نوع الملف غير مدعوم'), 'Icon: Unsupported file type');
  assert.equal(fr.tErr('رابط Google Play: رابط https صالح مطلوب'), 'Lien Google Play: Un lien https valide est requis');
  assert.equal(fr.tErr('حقل مجهول: رابط https صالح مطلوب'), 'حقل مجهول: Un lien https valide est requis', 'unknown label stays as is, the reason is still translated');
  assert.equal(en.tErr('رابط APK: ارفع الملف أو استخدم رابط https'), 'APK link: upload the file or use an https link');
  assert.equal(ar.tErr('يلزم تسجيل الدخول'), 'يلزم تسجيل الدخول', 'Arabic mode never rewrites server messages');
  assert.equal(en.tErr(undefined), '');
});

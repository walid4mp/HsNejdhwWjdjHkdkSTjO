/* WHSTO admin — core: namespace, i18n, DOM builder, API client, toasts, modal, hash router.
   No inline scripts/styles anywhere (strict CSP): everything is built with the DOM API. */
(function () {
  'use strict';
  const A = window.A = { csrf: '', me: null, lang: 'ar', TR: { en: {}, fr: {} }, views: {}, routes: [], dirty: false };

  // ------------------------------------------------------------------ i18n (Arabic text is the key; en/fr tables are optional)
  try { const l = localStorage.getItem('wadm_lang'); if (l === 'en' || l === 'fr' || l === 'ar') A.lang = l; } catch (e) { /* storage blocked */ }
  A.t = (s, vars) => {
    let r = (A.lang !== 'ar' && A.TR[A.lang] && A.TR[A.lang][s]) || s;
    if (vars) r = r.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
    return r;
  };
  A.addTR = rows => { for (const r of rows) { A.TR.en[r[0]] = r[1]; A.TR.fr[r[0]] = r[2]; } };
  // Server messages are Arabic. Exact match first; then numeric patterns [regex, key using {n}]; then composite «label: reason» -> both halves
  const PATTERNS = [[/^الملف أكبر من الحد المسموح \((\d+) MB\)$/, 'الملف أكبر من الحد المسموح ({n} MB)']];
  A.tErr = msg => {
    msg = String(msg == null ? '' : msg); const tr = A.TR[A.lang];
    if (A.lang === 'ar' || !tr) return msg;
    if (tr[msg]) return tr[msg];
    for (const p of PATTERNS) { const m = p[0].exec(msg); if (m && tr[p[1]]) return A.t(p[1], { n: m[1] }); }
    const i = msg.indexOf(': '); if (i > 0) { const a = msg.slice(0, i), b = msg.slice(i + 2); if (tr[a] || tr[b]) return (tr[a] || a) + ': ' + (tr[b] || b); }
    return msg;
  };
  A.applyLang = () => {
    document.documentElement.lang = A.lang; document.documentElement.dir = A.lang === 'ar' ? 'rtl' : 'ltr';
    document.title = 'WHSTO — ' + A.t('لوحة التحكم');
  };
  A.setLang = l => { A.lang = l; try { localStorage.setItem('wadm_lang', l); } catch (e) { /* ignore */ } A.applyLang(); };
  const t = A.t;

  // ------------------------------------------------------------------ DOM builder
  A.h = function (tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const k of Object.keys(attrs)) {
      const v = attrs[k]; if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'on') for (const ev of Object.keys(v)) el.addEventListener(ev, v[ev]);
      else if (k === 'data') for (const d of Object.keys(v)) el.dataset[d] = v[d];
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') { if (k !== 'value') el[k] = !!v; }
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    (function add(list) { for (const c of list) { if (c == null || c === false) continue; if (Array.isArray(c)) add(c); else el.appendChild(c.nodeType ? c : document.createTextNode(String(c))); } })(kids);
    if (attrs && attrs.value != null) el.value = attrs.value;            // after children so <select> works
    return el;
  };
  const h = A.h;
  A.clear = el => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  A.get = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
  A.set = (o, path, v) => { const p = path.split('.'); let c = o; for (let i = 0; i < p.length - 1; i++) { if (c[p[i]] == null || typeof c[p[i]] !== 'object') c[p[i]] = {}; c = c[p[i]]; } c[p[p.length - 1]] = v; };
  A.clone = o => JSON.parse(JSON.stringify(o));

  // ------------------------------------------------------------------ formatting
  const loc = () => (A.lang === 'ar' ? 'ar-EG-u-nu-latn' : A.lang === 'fr' ? 'fr-FR' : 'en-GB');
  A.fmtTime = ts => { if (!ts) return '—'; try { return new Date(ts).toLocaleString(loc(), { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return String(ts); } };
  A.fmtNum = n => { try { return Number(n || 0).toLocaleString(loc()); } catch (e) { return String(n); } };
  A.fmtBytes = n => { n = Number(n) || 0; return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; };
  A.fmtDur = s => { s = Math.round(s || 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  // ------------------------------------------------------------------ API
  A.api = async function (method, path, body) {
    const opts = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (method !== 'GET') opts.headers['X-CSRF-Token'] = A.csrf;
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    let r; try { r = await fetch(path, opts); } catch (e) { const err = new Error(t('تعذّر الاتصال بالخادم')); err.status = 0; throw err; }
    const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : {}; } catch (e) { /* not JSON */ }
    if (r.ok && j) return j;
    const err = new Error((j && j.error) ? A.tErr(j.error) : (t('خطأ') + ' ' + r.status)); err.status = r.status; err.data = j || {};
    if (r.status === 401 && A.onAuthLost && !/^\/api\/admin\/login/.test(path)) A.onAuthLost();
    if (r.status === 403 && j && j.code === '2fa-required' && A.on2faRequired) A.on2faRequired();
    throw err;
  };
  // Upload with progress (XMLHttpRequest, since fetch has no upload progress). Returns the JSON result.
  A.upload = (file, kind, onProgress) => new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/admin/upload?filename=' + encodeURIComponent(file.name) + '&kind=' + encodeURIComponent(kind || 'auto'));
    x.setRequestHeader('X-CSRF-Token', A.csrf); x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    x.onerror = () => reject(new Error(t('تعذّر الاتصال بالخادم')));
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (e) { /* ignore */ } if (x.status >= 200 && x.status < 300 && j.url) resolve(j); else { const err = new Error(j.error ? A.tErr(j.error) : (t('خطأ') + ' ' + x.status)); err.status = x.status; reject(err); } };
    x.send(file);
  });
  A.can = p => !!(A.me && A.me.perms && A.me.perms.includes(p));

  // ------------------------------------------------------------------ toasts / modal / confirm
  A.toast = (msg, kind) => {
    const box = document.getElementById('toasts'); if (!box) return;
    const el = h('div', { class: 'toast ' + (kind || 'ok'), role: kind === 'err' ? 'alert' : 'status' }, msg);
    box.appendChild(el); setTimeout(() => el.remove(), kind === 'err' ? 7000 : 3200);
  };
  A.err = e => A.toast((e && e.message) || t('حدث خطأ'), 'err');
  A.modal = function ({ title, body, actions, wide, onClose }) {
    const prev = document.activeElement;
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey); if (prev && prev.focus) prev.focus(); if (onClose) onClose(); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const box = h('div', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '' },
      h('div', { class: 'modal-h' }, h('b', { text: title || '' }), h('button', { class: 'x', type: 'button', 'aria-label': t('إغلاق'), on: { click: close } }, '✕')),
      h('div', { class: 'modal-b' }, body),
      actions && actions.length ? h('div', { class: 'modal-f' }, actions.map(a => h('button', { type: 'button', class: 'btn ' + (a.cls || ''), on: { click: () => a.onClick(close) } }, a.label))) : null);
    const back = h('div', { class: 'modal-back', on: { mousedown: e => { if (e.target === back) close(); } } }, box);
    document.body.appendChild(back); document.addEventListener('keydown', onKey);
    const first = box.querySelector('input,textarea,select,button.pri'); if (first) first.focus();
    return { close, el: box };
  };
  A.confirm = (msg, opts = {}) => new Promise(resolve => {
    let done = false; const fin = v => { if (!done) { done = true; resolve(v); } };
    const m = A.modal({ title: opts.title || t('تأكيد'), body: h('p', { class: 'confirm-msg', text: msg }), onClose: () => fin(false),
      actions: [{ label: t('إلغاء'), onClick: c => { fin(false); c(); } }, { label: opts.ok || t('تأكيد'), cls: opts.danger ? 'danger' : 'pri', onClick: c => { fin(true); c(); } }] });
    return m;
  });

  // ------------------------------------------------------------------ unsaved-changes guard
  A.setDirty = v => { A.dirty = !!v; };
  window.addEventListener('beforeunload', e => { if (A.dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ------------------------------------------------------------------ router  (#/path?query)
  A.route = (pattern, handler, perm) => {
    const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (m, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    A.routes.push({ pattern, re, keys, handler, perm });
  };
  A.parseHash = () => {
    const raw = (location.hash || '#/').slice(1); const q = raw.indexOf('?');
    const path = (q < 0 ? raw : raw.slice(0, q)) || '/'; const query = {};
    if (q >= 0) new URLSearchParams(raw.slice(q + 1)).forEach((v, k) => { query[k] = v; });
    return { path, query };
  };
  A.go = hash => { if (location.hash === hash) A.render(); else location.hash = hash; };
  let token = 0, lastHash = location.hash;
  A.render = async function () {
    const main = document.getElementById('main'); if (!main) return;
    const my = ++token; const { path, query } = A.parseHash();
    let hit = null, params = {};
    for (const r of A.routes) { const m = r.re.exec(path); if (m) { hit = r; r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); break; } }
    A.clear(main); main.scrollTop = 0; window.scrollTo(0, 0);
    if (A.markNav) A.markNav(path);
    if (!hit) { main.appendChild(h('div', { class: 'card empty' }, h('h2', { text: '404' }), h('p', { text: t('الصفحة غير موجودة') }), h('a', { class: 'btn pri', href: '#/', text: t('الرئيسية') }))); return; }
    if (hit.perm && !A.can(hit.perm)) { main.appendChild(h('div', { class: 'card empty' }, h('h2', { text: '403' }), h('p', { text: t('لا تملك صلاحية لهذه الصفحة') }))); return; }
    main.appendChild(h('div', { class: 'loading', text: t('جاري التحميل…') }));
    try {
      const node = await hit.handler({ params, query, path });
      if (my !== token) return;
      A.clear(main); if (node) main.appendChild(node);
    } catch (e) {
      if (my !== token) return;
      A.clear(main);
      main.appendChild(h('div', { class: 'card empty' }, h('h2', { text: t('تعذّر تحميل الصفحة') }), h('p', { class: 'err-text', text: e.message || '' }), h('button', { class: 'btn pri', type: 'button', on: { click: () => A.render() } }, t('إعادة المحاولة'))));
    }
  };
  window.addEventListener('hashchange', async e => {
    if (A.dirty) {
      const ok = await A.confirm(t('لديك تغييرات غير محفوظة في هذه الصفحة. هل تريد المغادرة وتجاهلها؟'), { danger: true, ok: t('مغادرة') });
      if (!ok) { history.replaceState(null, '', lastHash || '#/'); return; }
      A.dirty = false;
    }
    lastHash = location.hash; A.render();
  });
  A.noteHash = () => { lastHash = location.hash; };
})();

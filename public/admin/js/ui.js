/* WHSTO admin — reusable UI pieces (forms bound to plain objects, tables, tabs, media picker, list editor). */
(function () {
  'use strict';
  const A = window.A, h = A.h, t = A.t;
  const U = A.ui = {};

  U.card = (title, ...kids) => h('section', { class: 'card' }, title ? h('h3', { class: 'card-t', text: title }) : null, ...kids);
  U.btn = (label, onClick, cls, attrs) => h('button', Object.assign({ type: 'button', class: 'btn ' + (cls || ''), on: { click: onClick } }, attrs || {}), label);
  U.chip = (text, kind) => h('span', { class: 'chip ' + (kind || '') , text });
  U.empty = text => h('div', { class: 'empty-row', text });
  U.head = (title, ...actions) => h('div', { class: 'page-h' }, h('h2', { text: title }), h('div', { class: 'page-act' }, ...actions));
  U.field = (label, control, hint) => h('label', { class: 'fld' }, h('span', { class: 'lbl', text: label }), control, hint ? h('small', { class: 'hint', text: hint }) : null);
  U.row = (...kids) => h('div', { class: 'row2' }, ...kids);

  // --- inputs bound to an object path (mark the page dirty on input) ---
  const mark = () => A.setDirty(true);
  U.inp = (obj, path, attrs) => { const el = h('input', Object.assign({ type: 'text' }, attrs || {})); el.value = A.get(obj, path) == null ? '' : A.get(obj, path); el.addEventListener('input', () => { A.set(obj, path, el.value); mark(); }); return el; };
  U.num = (obj, path, attrs) => { const el = h('input', Object.assign({ type: 'number', inputmode: 'numeric' }, attrs || {})); el.value = A.get(obj, path) == null ? '' : A.get(obj, path); el.addEventListener('input', () => { A.set(obj, path, el.value === '' ? 0 : Number(el.value)); mark(); }); return el; };
  U.txt = (obj, path, attrs) => { const el = h('textarea', Object.assign({ rows: 3 }, attrs || {})); el.value = A.get(obj, path) == null ? '' : A.get(obj, path); el.addEventListener('input', () => { A.set(obj, path, el.value); mark(); }); return el; };
  U.sel = (obj, path, options, attrs) => { const el = h('select', attrs || {}, options.map(o => h('option', { value: o.v, text: o.l }))); el.value = A.get(obj, path) == null ? options[0].v : A.get(obj, path); el.addEventListener('change', () => { A.set(obj, path, el.value); mark(); }); return el; };
  U.chk = (obj, path, label, onChange) => { const el = h('input', { type: 'checkbox' }); el.checked = !!A.get(obj, path); el.addEventListener('change', () => { A.set(obj, path, el.checked); mark(); if (onChange) onChange(el.checked); }); return h('label', { class: 'switch' }, el, h('span', { class: 'sw' }), h('span', { text: label })); };
  U.color = (obj, path) => { const el = h('input', { type: 'color' }); el.value = A.get(obj, path) || '#000000'; el.addEventListener('input', () => { A.set(obj, path, el.value); mark(); }); return el; };
  // Arabic + English + French (an empty French field falls back to English on the site, with a notice)
  U.bi = (label, obj, path, { area, rows, ph } = {}) => {
    const mk = l => { const at = { dir: l === 'ar' ? 'rtl' : 'ltr', placeholder: ph || '', 'aria-label': label + ' (' + l.toUpperCase() + ')', lang: l }; return area ? U.txt(obj, path + '.' + l, Object.assign({ rows: rows || 3 }, at)) : U.inp(obj, path + '.' + l, at); };
    return h('div', { class: 'fld bi' }, h('span', { class: 'lbl', text: label }), h('div', { class: 'bi-g' }, h('div', null, h('small', { class: 'tag', text: 'AR' }), mk('ar')), h('div', null, h('small', { class: 'tag', text: 'EN' }), mk('en')), h('div', null, h('small', { class: 'tag', text: 'FR' }), mk('fr'))));
  };

  // --- table ---
  U.table = (headers, rows, cls) => h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl ' + (cls || '') },
    h('thead', null, h('tr', null, headers.map(x => h('th', { text: x })))),
    h('tbody', null, rows.length ? rows.map(r => h('tr', null, r.map(c => h('td', null, c)))) : h('tr', null, h('td', { colspan: headers.length, class: 'muted', text: t('لا توجد بيانات بعد') })))));
  U.tabs = (items, active, hrefFn) => h('div', { class: 'tabs', role: 'tablist' }, items.map(i => h('a', { class: 'tab' + (i.id === active ? ' on' : ''), href: hrefFn(i.id), role: 'tab', text: i.label })));
  U.kpi = (n, label, note) => h('div', { class: 'kpi' }, h('b', { text: A.fmtNum(n) }), h('span', { text: label }), note ? h('small', { text: note }) : null);

  // --- save bar (sticky) ---
  U.savebar = (onSave, label, extra) => { const b = U.btn(label || t('حفظ'), async () => { b.disabled = true; try { await onSave(); A.setDirty(false); } catch (e) { A.err(e); } b.disabled = false; }, 'pri'); return h('div', { class: 'savebar' }, b, extra || null); };

  // --- media field: preview + URL + upload + library + clear ---
  const extOf = u => (String(u).split('?')[0].split('.').pop() || '').toLowerCase();
  const isImg = u => /^(jpg|jpeg|png|webp|gif|svg)$/.test(extOf(u)), isVid = u => /^(mp4|webm)$/.test(extOf(u));
  U.media = (obj, path, { label, kind = 'image', hint } = {}) => {
    const wrap = h('div', { class: 'media' }); const prev = h('div', { class: 'media-prev' }); const info = h('small', { class: 'hint' });
    const url = h('input', { type: 'text', dir: 'ltr', placeholder: kind === 'apk' ? '/uploads/… .apk  |  https://…' : '/uploads/… | /assets/img/… | https://…' });
    const drawPrev = () => {
      A.clear(prev); const v = A.get(obj, path) || '';
      if (!v) prev.appendChild(h('span', { class: 'muted', text: kind === 'apk' ? '📦' : '🖼' }));
      else if (kind === 'apk') prev.appendChild(h('span', { text: '📦' }));
      else if (isVid(v)) prev.appendChild(h('video', { src: v, muted: true, preload: 'metadata' }));
      else prev.appendChild(h('img', { src: v, alt: '' }));
    };
    url.value = A.get(obj, path) || '';
    url.addEventListener('input', () => { A.set(obj, path, url.value.trim()); mark(); drawPrev(); });
    const set = v => { A.set(obj, path, v); url.value = v; mark(); drawPrev(); };
    const fi = h('input', { type: 'file', class: 'hidden', accept: kind === 'apk' ? '.apk' : kind === 'video' ? 'video/mp4,video/webm,.mp4,.webm' : 'image/jpeg,image/png,image/webp,image/gif' });
    const bar = h('div', { class: 'progress hidden' }, h('i'));
    fi.addEventListener('change', async () => {
      const f = fi.files[0]; if (!f) return; bar.classList.remove('hidden'); bar.firstChild.style.width = '0%'; info.textContent = '';
      try {
        const r = await A.upload(f, kind, p => { bar.firstChild.style.width = Math.round(p * 100) + '%'; });
        set(r.url); info.textContent = t('تم الرفع') + ' · ' + A.fmtBytes(r.size) + (r.sha256 ? ' · SHA-256: ' + r.sha256 : ''); A.toast(t('تم رفع الملف'));
      } catch (e) { A.err(e); }
      bar.classList.add('hidden'); fi.value = '';
    });
    wrap.append(prev, h('div', { class: 'media-c' }, url,
      h('div', { class: 'media-b' }, U.btn('⬆ ' + t('رفع'), () => fi.click(), 'sm'), U.btn('🗂 ' + t('من المكتبة'), () => U.library(kind, set), 'sm'), U.btn('✕', () => set(''), 'sm ghost', { title: t('مسح'), 'aria-label': t('مسح') })), bar, info, fi));
    drawPrev();
    return h('div', { class: 'fld' }, label ? h('span', { class: 'lbl', text: label }) : null, wrap, hint ? h('small', { class: 'hint', text: hint }) : null);
  };
  // library modal (uploaded files) -> onPick(url)
  U.library = async (kind, onPick) => {
    const body = h('div', { class: 'lib' }, h('div', { class: 'loading', text: t('جاري التحميل…') }));
    const m = A.modal({ title: t('مكتبة الوسائط'), body, wide: true });
    try {
      const r = await A.api('GET', '/api/admin/uploads');
      const ok = u => (kind === 'apk' ? extOf(u) === 'apk' : kind === 'video' ? isVid(u) : isImg(u));
      const items = r.items.filter(i => ok(i.url)); A.clear(body);
      if (!items.length) body.appendChild(U.empty(t('لا توجد ملفات مناسبة. ارفع ملفًا أولًا.')));
      body.appendChild(h('div', { class: 'lib-g' }, items.map(i => h('button', { type: 'button', class: 'lib-i', on: { click: () => { onPick(i.url); m.close(); } } },
        kind === 'apk' ? h('span', { class: 'big', text: '📦' }) : kind === 'video' ? h('video', { src: i.url, muted: true, preload: 'metadata' }) : h('img', { src: i.url, alt: '' }),
        h('small', { text: i.name }), h('small', { class: 'muted', text: A.fmtBytes(i.size) })))));
    } catch (e) { A.clear(body); body.appendChild(h('p', { class: 'err-text', text: e.message })); }
  };

  // --- list editor: rows with up / down / remove and an add button. render(item, i) returns a Node. ---
  U.list = (arr, render, makeNew, { addLabel, max = 99, empty } = {}) => {
    const box = h('div', { class: 'list' });
    const draw = () => {
      A.clear(box);
      if (!arr.length && empty) box.appendChild(U.empty(empty));
      arr.forEach((it, i) => box.appendChild(h('div', { class: 'list-i' }, h('div', { class: 'list-c' }, render(it, i, draw)),
        h('div', { class: 'list-a' },
          U.btn('↑', () => { if (i > 0) { arr.splice(i - 1, 0, arr.splice(i, 1)[0]); mark(); draw(); } }, 'sm ghost', { disabled: i === 0 ? true : null, 'aria-label': t('أعلى') }),
          U.btn('↓', () => { if (i < arr.length - 1) { arr.splice(i + 1, 0, arr.splice(i, 1)[0]); mark(); draw(); } }, 'sm ghost', { disabled: i === arr.length - 1 ? true : null, 'aria-label': t('أسفل') }),
          U.btn('🗑', () => { arr.splice(i, 1); mark(); draw(); }, 'sm danger', { 'aria-label': t('حذف') })))));
      if (arr.length < max) box.appendChild(U.btn('＋ ' + (addLabel || t('إضافة')), () => { arr.push(makeNew()); mark(); draw(); }, 'sm'));
    };
    draw(); return box;
  };

  // --- global date helper ---
  U.today = () => new Date().toISOString().slice(0, 10);
  U.open = (href) => window.open(href, '_blank', 'noopener');
  U.publicPath = app => (app.url_mode === 'root' ? '/' + app.slug + '/' : '/apps/' + app.slug + '/');
})();

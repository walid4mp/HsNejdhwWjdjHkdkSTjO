/* WHSTO admin — site content: hub, texts (slots), legal pages, site settings, SEO, buttons, contact & social, news & banners */
(function () {
  'use strict';
  const A = window.A, h = A.h, t = A.t, U = A.ui;
  const json = (m, p, b) => A.api(m, p, b);
  const norm = v => (v == null ? '' : typeof v === 'string' ? v : JSON.stringify({ ar: (v && v.ar) || '', en: (v && v.en) || '' }));
  const openPv = path => U.open('/preview' + path);
  const loadDraft = async () => (await json('GET', '/api/admin/content'));

  // generic modal editor for list items (buttons / news / banners)
  const editModal = ({ title, obj, build, save, wide }) => {
    const body = build(obj);
    A.modal({
      title, body, wide, onClose: () => A.setDirty(false),
      actions: [{ label: t('إلغاء'), onClick: c => c() },
        { label: t('حفظ'), cls: 'pri', onClick: async c => { try { await save(obj); A.setDirty(false); c(); A.toast(t('تم الحفظ في المسودة')); A.render(); } catch (e) { A.err(e); } } }]
    });
    A.setDirty(false);
  };
  const delItem = async (what, api, id) => {
    const ok = await A.confirm(t('حذف {w} من المسودة؟ لن يختفي من الموقع العام حتى تنشر التغييرات.', { w: what }), { danger: true, ok: t('حذف') });
    if (!ok) return; try { await json('DELETE', api + '/' + encodeURIComponent(id)); A.toast(t('تم الحذف من المسودة')); A.render(); } catch (e) { A.err(e); }
  };

  // ------------------------------------------------------------------ hub
  A.route('/content', async () => {
    const root = h('div', { class: 'page' }, U.head(t('محتوى الموقع')));
    const tile = (href, ic, title, desc) => h('a', { class: 'card', href }, h('h3', { class: 'card-t', text: ic + ' ' + title }), h('p', { class: 'muted', text: desc }));
    root.appendChild(h('p', { class: 'hint', text: t('كل ما في الموقع قابل للتعديل من هنا. التعديلات تُحفظ كمسودة وتُنشر بضغطة واحدة من صفحة النشر.') }));
    root.appendChild(h('div', { class: 'grid2' },
      tile('#/content/texts/home', '🏠', t('نصوص الصفحة الرئيسية'), t('العناوين والفقرات والأزرار في كل أقسام الصفحة الرئيسية')),
      tile('#/content/texts/global', '🧭', t('الرأس والتذييل'), t('روابط القائمة العلوية ونصوص التذييل')),
      tile('#/content/texts/contact', '☎️', t('نصوص صفحة التواصل'), t('عناوين وبطاقات صفحة التواصل ونموذج الرسائل')),
      tile('#/content/texts/apps', '🪐', t('كون التطبيقات وصفحات التطبيقات'), t('النصوص المشتركة في صفحة التطبيقات وصفحة كل تطبيق')),
      tile('#/content/texts/about', 'ℹ️', t('من نحن'), t('الرؤية والرسالة والقيم ومجالات العمل')),
      tile('#/content/texts/services', '🛠', t('الخدمات'), t('بطاقات الخدمات ونص الشراكة')),
      tile('#/content/texts/support', '🛟', t('الدعم'), t('الأسئلة الشائعة وقنوات الدعم')),
      tile('#/content/texts/legal', '📜', t('صفحة السياسات'), t('عنوان صفحة السياسات والروابط')),
      tile('#/content/docs', '🔒', t('الخصوصية والشروط'), t('تحرير سياسة الخصوصية والشروط للموقع ولكل تطبيق')),
      tile('#/content/site', '🎨', t('المظهر والأقسام'), t('الألوان وترتيب أقسام الصفحة الرئيسية وشريط الأرقام وفيديو العرض')),
      tile('#/content/seo', '🔎', 'SEO', t('عنوان ووصف الصفحات لمحركات البحث')),
      tile('#/contact', '✉️', t('البريد والواتساب والشبكات'), t('تغيير البريد ورقم واتساب وروابط التواصل الاجتماعي في كل الموقع')),
      tile('#/buttons', '🔘', t('الأزرار والروابط'), t('إضافة وتعديل الأزرار في الصفحات')),
      tile('#/news', '📰', t('الأخبار والإعلانات'), t('أخبار الصفحة الرئيسية وأشرطة الإعلان')),
      tile('#/media', '🖼', t('مكتبة الوسائط'), t('الصور والفيديوهات وملفات APK المرفوعة'))));
    return root;
  }, 'content:read');

  // ------------------------------------------------------------------ texts (slots)
  const PAGE_ORDER = ['home', 'global', 'apps', 'about', 'services', 'news', 'support', 'contact', 'legal', 'notfound'];
  const PAGE_NAMES = { home: 'الرئيسية', global: 'الرأس والتذييل', apps: 'كون التطبيقات وصفحات التطبيقات', about: 'من نحن', services: 'الخدمات', news: 'الأخبار', support: 'الدعم', contact: 'التواصل', app: 'قالب التطبيق', legal: 'السياسات', notfound: 'صفحة 404' };
  const SEC_NAMES = { hero: 'الواجهة', apps: 'التطبيقات', about: 'من نحن', news: 'الأخبار', support: 'الدعم', main: 'المحتوى', features: 'المميزات', legal: 'السياسات', shots: 'لقطات الشاشة', video: 'الفيديو', ah: 'رأس الصفحة', sec: 'الأقسام', footer: 'التذييل', header: 'القائمة العلوية' };
  const PV = { home: '/', global: '/', apps: '/apps/', about: '/about/', services: '/services/', news: '/news/', support: '/support/', contact: '/contact/', legal: '/privacy/', notfound: '/__missing__/' };

  A.route('/content/texts/:page', async ({ params, query }) => {
    const r = await json('GET', '/api/admin/slots?page=' + encodeURIComponent(params.page));
    const root = h('div', { class: 'page' });
    const prefixes = PAGE_ORDER.filter(p => r.pages[p]).concat(Object.keys(r.pages).filter(p => !PAGE_ORDER.includes(p)));
    root.appendChild(U.head(t('نصوص الموقع'), h('a', { class: 'btn', href: '#/content' }, '← ' + t('محتوى الموقع')), PV[params.page] ? U.btn('👁 ' + t('معاينة المسودة'), () => openPv(PV[params.page]), '') : null));
    root.appendChild(U.tabs(prefixes.map(p => ({ id: p, label: t(PAGE_NAMES[p] || p) + ' (' + r.pages[p] + ')' })), params.page, id => '#/content/texts/' + id));
    root.appendChild(h('p', { class: 'hint', text: t('اترك الحقل فارغًا لاستخدام النص الافتراضي المعروض كمثال داخل الحقل. زر ↺ يعيد الحقل للافتراضي.') }));
    const canW = A.can('content:write');
    const filter = h('input', { type: 'search', placeholder: t('ابحث في النصوص…'), 'aria-label': t('بحث') });
    root.appendChild(h('div', { class: 'fld' }, filter));
    const cur = {}, orig = {}, rows = [];
    const isSingle = it => it.kind === 'href' || it.kind === 'src';
    const curNorm = it => {
      const v = cur[it.key]; if (isSingle(it)) return String(v.v || '').trim();
      const ar = v.ar.trim() ? v.ar : '', en = v.en.trim() ? v.en : '', fr = v.fr.trim() ? v.fr : ''; return ar || en || fr ? JSON.stringify({ ar, en, fr }) : '';
    };
    const wrap = h('div', { class: 'list' });
    let lastSec = '';
    for (const it of r.items) {
      const sec = it.key.split('.')[1] || '';
      if (sec !== lastSec) { lastSec = sec; wrap.appendChild(h('h3', { class: 'card-t', text: t(SEC_NAMES[sec] || sec) })); }
      const v = it.value;
      cur[it.key] = isSingle(it) ? { v: typeof v === 'string' ? v : '' } : { ar: (v && v.ar) || '', en: (v && v.en) || '', fr: (v && v.fr) || '' };
      orig[it.key] = curNorm(it);
      const row = h('div', { class: 'slotrow' + (query.k === it.key ? ' focus' : ''), data: { key: it.key } });
      const body = h('div');
      const draw = () => {
        A.clear(body);
        if (it.kind === 'href') body.appendChild(U.field(t('الرابط'), U.inp(cur[it.key], 'v', { dir: 'ltr', placeholder: it.def || '' })));
        else if (it.kind === 'src') body.appendChild(U.media(cur[it.key], 'v', { kind: 'image', hint: t('الافتراضي') + ': ' + (it.def || '—') }));
        else {
          const long = it.kind === 'html' || Math.max(((it.def || {}).ar || '').length, ((it.def || {}).en || '').length) > 70;
          const mk = l => {
            const o = cur[it.key];
            const el = long ? h('textarea', { rows: it.kind === 'html' ? 5 : 3, dir: l === 'ar' ? 'rtl' : 'ltr', placeholder: (it.def || {})[l] || '' }) : h('input', { type: 'text', dir: l === 'ar' ? 'rtl' : 'ltr', placeholder: (it.def || {})[l] || '' });
            el.value = o[l] || ''; el.disabled = !canW; el.addEventListener('input', () => { o[l] = el.value; A.setDirty(true); }); return el;
          };
          body.appendChild(h('div', { class: 'bi-g' }, h('div', null, h('small', { class: 'tag', text: 'AR' }), mk('ar')), h('div', null, h('small', { class: 'tag', text: 'EN' }), mk('en')), h('div', null, h('small', { class: 'tag', text: 'FR' }), mk('fr'))));
          if (it.kind === 'html') body.appendChild(h('small', { class: 'hint', text: t('HTML بسيط مسموح: p, b, strong, em, ul, li, a, br, h3…') }));
        }
      };
      const reset = U.btn('↺', () => { cur[it.key] = isSingle(it) ? { v: '' } : { ar: '', en: '', fr: '' }; draw(); A.setDirty(true); }, 'sm ghost', { title: t('إعادة للافتراضي'), 'aria-label': t('إعادة للافتراضي') });
      draw();
      row.append(h('div', { class: 'sect-h' }, h('span', { class: 'key', text: it.key }), canW ? reset : null), body);
      rows.push({ row, it }); wrap.appendChild(row);
    }
    filter.addEventListener('input', () => {
      const q = filter.value.trim().toLowerCase();
      rows.forEach(({ row, it }) => { const hay = (it.key + ' ' + JSON.stringify(it.def) + ' ' + JSON.stringify(cur[it.key])).toLowerCase(); row.classList.toggle('hidden', !!q && !hay.includes(q)); });
    });
    root.appendChild(wrap);
    if (query.k) setTimeout(() => { const el = wrap.querySelector('.slotrow.focus'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' }); }, 60);
    if (canW) root.appendChild(U.savebar(async () => {
      const slots = {};
      for (const { it } of rows) {
        const now = curNorm(it); if (now === orig[it.key]) continue;
        if (isSingle(it)) slots[it.key] = now || null;
        else { const v = cur[it.key]; slots[it.key] = { ar: v.ar.trim() ? v.ar : null, en: v.en.trim() ? v.en : null, fr: v.fr.trim() ? v.fr : null }; }
      }
      if (!Object.keys(slots).length) { A.toast(t('لا توجد تغييرات للحفظ')); return; }
      await json('PUT', '/api/admin/slots', { slots });
      for (const { it } of rows) orig[it.key] = curNorm(it);
      A.toast(t('تم الحفظ في المسودة — انشر ليراه الزوار'));
    }, t('حفظ النصوص')));
    return root;
  }, 'content:read');

  // ------------------------------------------------------------------ legal docs
  const docKind = k => (k.endsWith('privacy') ? t('الخصوصية') : k.endsWith('terms') ? t('الشروط') : t('حذف الحساب'));
  const docPath = (key, apps) => { if (!key.includes(':')) return '/' + key + '/'; const [id, k] = key.split(':'); const a = apps.find(x => x.id === id); return a ? U.publicPath(a) + k + '/' : null; };
  A.route('/content/docs', async () => {
    const [dl, ap] = await Promise.all([json('GET', '/api/admin/docs'), json('GET', '/api/admin/apps')]);
    const apps = ap.apps; const have = new Set(dl.items.map(x => x.key));
    const root = h('div', { class: 'page' }, U.head(t('الصفحات القانونية'), h('a', { class: 'btn', href: '#/content' }, '← ' + t('محتوى الموقع'))));
    const nameOf = k => (k.includes(':') ? (apps.find(a => a.id === k.split(':')[0]) || { name: k.split(':')[0] }).name : 'WHSTO.com');
    root.appendChild(U.card(t('الصفحات الحالية'), U.table([t('العنوان'), t('النوع'), t('الخاص بـ'), t('المفتاح'), ''], dl.items.map(d => [
      d.title[A.lang === 'ar' ? 'ar' : 'en'] || d.title.ar || d.title.en, docKind(d.key), nameOf(d.key), h('span', { class: 'mono', dir: 'ltr', text: d.key }),
      h('div', { class: 'quick' }, h('a', { class: 'btn sm pri', href: '#/content/docs/' + encodeURIComponent(d.key) }, '✏️ ' + t('تحرير')), U.btn('👁', () => { const p = docPath(d.key, apps); if (p) openPv(p); }, 'sm', { 'aria-label': t('معاينة') }))
    ])), h('p', { class: 'hint', text: t('الصفحات العامة: /privacy/ و /terms/. صفحات التطبيقات: /apps/اسم-التطبيق/privacy/ .') })));
    if (A.can('content:write')) {
      const missing = [];
      for (const a of apps) for (const k of ['privacy', 'terms', 'delete-account', 'support']) if (!have.has(a.id + ':' + k)) missing.push([a, k]);
      for (const k of ['privacy', 'terms']) if (!have.has(k)) missing.push([{ id: '', name: 'WHSTO.com' }, k]);
      if (missing.length) root.appendChild(U.card(t('إضافة صفحة'), h('div', { class: 'quick' }, missing.map(([a, k]) => h('a', { class: 'btn', href: '#/content/docs/' + encodeURIComponent((a.id ? a.id + ':' : '') + k) }, '＋ ' + a.name + ' — ' + docKind(k))))));
    }
    return root;
  }, 'content:read');

  const wrapSel = (ta, open, close) => {
    const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value; const sel = v.slice(s, e) || t('نص');
    ta.value = v.slice(0, s) + open + sel + close + v.slice(e); ta.focus(); ta.selectionStart = s + open.length; ta.selectionEnd = s + open.length + sel.length; ta.dispatchEvent(new Event('input'));
  };
  const askUrl = cb => {
    const box = { u: 'https://' };
    A.modal({ title: t('إدراج رابط'), body: U.field(t('الرابط (https://… أو mailto:…)'), U.inp(box, 'u', { dir: 'ltr' })), onClose: () => A.setDirty(false),
      actions: [{ label: t('إلغاء'), onClick: c => c() }, { label: t('إدراج'), cls: 'pri', onClick: c => { if (/^(https?:\/\/|mailto:|tel:|\/)/i.test(box.u.trim())) { c(); cb(box.u.trim()); } else A.toast(t('رابط غير صالح'), 'err'); } }] });
  };
  const toolbar = ta => h('div', { class: 'tb' },
    [['H2', '<h2>', '</h2>'], ['H3', '<h3>', '</h3>'], ['¶', '<p>', '</p>'], ['B', '<strong>', '</strong>'], ['I', '<em>', '</em>'], ['• ' + t('قائمة'), '<ul>\n<li>', '</li>\n</ul>'], ['↵', '<br>', '']].map(([l, o, c]) => U.btn(l, () => wrapSel(ta, o, c), 'sm', { title: o + c })),
    U.btn('🔗 ' + t('رابط'), () => askUrl(u => wrapSel(ta, '<a href="' + u.replace(/["<>]/g, '') + '">', '</a>')), 'sm'));

  A.route('/content/docs/:key', async ({ params }) => {
    const key = params.key; const ap = await json('GET', '/api/admin/apps'); const apps = ap.apps;
    let doc, isNew = false;
    try { doc = (await json('GET', '/api/admin/docs/' + encodeURIComponent(key))).doc; }
    catch (e) {
      if (e.status !== 404) throw e;
      isNew = true; const k = key.split(':').pop(); const a = key.includes(':') ? apps.find(x => x.id === key.split(':')[0]) : null; const nm = a ? a.name : 'WHSTO.com';
      if (key.includes(':') && !a) throw new Error(t('التطبيق غير موجود'));
      doc = { title: { ar: (k === 'privacy' ? 'سياسة الخصوصية — ' : k === 'terms' ? 'الشروط والأحكام — ' : 'حذف الحساب — ') + nm, en: (k === 'privacy' ? 'Privacy Policy — ' : k === 'terms' ? 'Terms & Conditions — ' : 'Delete your account — ') + nm }, updated: { ar: '', en: '' }, note: { ar: '', en: '' }, body: { ar: '<p></p>', en: '<p></p>' }, seo: { title: { ar: '', en: '' }, description: { ar: '', en: '' } } };
    }
    doc.seo = doc.seo || { title: { ar: '', en: '' }, description: { ar: '', en: '' } };
    const canW = A.can('content:write'); const root = h('div', { class: 'page' });
    const path = docPath(key, apps);
    const docTitle = doc.title[A.lang === 'ar' ? 'ar' : 'en'] || doc.title.ar || doc.title.en || '';
    root.appendChild(U.head((isNew ? t('صفحة جديدة') : t('تحرير')) + (docTitle ? ': ' + docTitle : ''), h('a', { class: 'btn', href: '#/content/docs' }, '← ' + t('الصفحات القانونية')), !isNew && path ? U.btn('👁 ' + t('معاينة المسودة'), () => openPv(path), '') : null));
    if (isNew) root.appendChild(h('div', { class: 'banner warn' }, t('هذه الصفحة غير موجودة بعد؛ ستُنشأ في المسودة عند الحفظ.')));
    const tas = {};
    const bodyField = (l, label) => { const ta = U.txt(doc, 'body.' + l, { rows: 18, dir: l === 'ar' ? 'rtl' : 'ltr', class: 'code' }); tas[l] = ta; return h('div', { class: 'fld' }, h('span', { class: 'lbl', text: label }), canW ? toolbar(ta) : null, ta); };
    root.appendChild(U.card(t('العنوان والبيانات'), U.bi(t('عنوان الصفحة'), doc, 'title'), U.bi(t('تاريخ آخر تحديث (نص)'), doc, 'updated', { ph: t('مثال: آخر تحديث: 1 ديسمبر 2026') }), U.bi(t('ملاحظة أعلى الصفحة (اختياري)'), doc, 'note', { area: true, rows: 2 })));
    root.appendChild(U.card(t('المحتوى (HTML مبسّط)'), h('p', { class: 'hint', text: t('الوسوم المسموحة: h2 h3 p ul ol li strong em a br table. أي وسوم أو سكربتات أخرى تُحذف تلقائيًا عند الحفظ.') }), bodyField('ar', t('النص العربي')), bodyField('en', t('النص الإنجليزي'))));
    root.appendChild(U.card('SEO', U.bi(t('عنوان الصفحة (Title)'), doc, 'seo.title'), U.bi(t('وصف الصفحة (Description)'), doc, 'seo.description', { area: true, rows: 2 })));
    if (canW) {
      const extra = h('span', { class: 'quick' });
      if (!isNew && key.includes(':')) extra.appendChild(U.btn('🗑 ' + t('حذف الصفحة'), async () => { const ok = await A.confirm(t('حذف هذه الصفحة القانونية من المسودة؟'), { danger: true, ok: t('حذف') }); if (!ok) return; try { await json('DELETE', '/api/admin/docs/' + encodeURIComponent(key)); A.setDirty(false); A.toast(t('تم الحذف من المسودة')); A.go('#/content/docs'); } catch (e) { A.err(e); } }, 'danger'));
      root.appendChild(U.savebar(async () => {
        const r = await json('PUT', '/api/admin/docs/' + encodeURIComponent(key), doc);
        doc.body = r.doc.body; for (const l of ['ar', 'en']) tas[l].value = doc.body[l];
        A.toast(t('تم الحفظ في المسودة — انشر ليراه الزوار'));
        if (isNew) { isNew = false; A.setDirty(false); A.render(); }
      }, t('حفظ الصفحة'), extra));
    }
    return root;
  }, 'content:read');

  // ------------------------------------------------------------------ site settings: sections, theme, stats, demo video
  const DEF_THEME = { bg: '#090b16', bg2: '#0e1124', acc: '#7029d9', acc2: '#167bfa', gold: '#d9ac45', ok: '#3ddc97', txt: '#f1f2fb', mut: '#9ea3c7' };
  const THEME_L = { bg: 'الخلفية', bg2: 'خلفية ثانوية', acc: 'اللون الأساسي', acc2: 'اللون الثانوي', gold: 'ذهبي (تمييز)', ok: 'أخضر (نجاح)', txt: 'لون النص', mut: 'نص خافت' };
  const SEC_L = { hero: 'الواجهة الرئيسية', apps: 'التطبيقات', about: 'من نحن', services: 'الخدمات', news: 'الأخبار', support: 'الدعم والتواصل' };
  A.route('/content/site', async () => {
    const { draft } = await loadDraft(); const s = A.clone(draft.site);
    s.theme = Object.assign({}, DEF_THEME, s.theme || {}); s.stats = s.stats || []; s.home_sections = s.home_sections || ['hero', 'apps', 'about', 'services', 'news', 'support'].map(id => ({ id, visible: true }));
    const canW = A.can('content:write'); const root = h('div', { class: 'page' }, U.head(t('المظهر والأقسام'), h('a', { class: 'btn', href: '#/content' }, '← ' + t('محتوى الموقع')), U.btn('👁 ' + t('معاينة المسودة'), () => openPv('/'), '')));
    const secBox = h('div', { class: 'list' });
    const drawSec = () => {
      A.clear(secBox);
      s.home_sections.forEach((x, i) => secBox.appendChild(h('div', { class: 'list-i' }, h('div', { class: 'list-c' }, U.chk(x, 'visible', t(SEC_L[x.id] || x.id))),
        h('div', { class: 'list-a' }, U.btn('↑', () => { if (i > 0) { s.home_sections.splice(i - 1, 0, s.home_sections.splice(i, 1)[0]); A.setDirty(true); drawSec(); } }, 'sm ghost', { disabled: i === 0 ? true : null, 'aria-label': t('أعلى') }),
          U.btn('↓', () => { if (i < s.home_sections.length - 1) { s.home_sections.splice(i + 1, 0, s.home_sections.splice(i, 1)[0]); A.setDirty(true); drawSec(); } }, 'sm ghost', { disabled: i === s.home_sections.length - 1 ? true : null, 'aria-label': t('أسفل') })))));
    };
    drawSec();
    root.appendChild(U.card(t('أقسام الصفحة الرئيسية'), h('p', { class: 'hint', text: t('رتّب الأقسام أو أخفِ أي قسم. قسم الأخبار لا يظهر تلقائيًا إذا لم توجد أخبار منشورة.') }), secBox));
    const th = h('div', { class: 'row3' }); const colorInputs = {};
    const drawTheme = () => { A.clear(th); for (const k of Object.keys(DEF_THEME)) { const c = U.color(s, 'theme.' + k); colorInputs[k] = c; th.appendChild(U.field(t(THEME_L[k]), h('div', { class: 'quick' }, c, h('span', { class: 'mono', dir: 'ltr', text: s.theme[k] })))); c.addEventListener('input', () => { c.parentNode.lastChild.textContent = c.value; }); } };
    drawTheme();
    root.appendChild(U.card(t('الألوان'), th, h('div', { class: 'quick' }, U.btn('↺ ' + t('استعادة الألوان الافتراضية'), () => { s.theme = Object.assign({}, DEF_THEME); A.setDirty(true); drawTheme(); }, 'sm'))));
    root.appendChild(U.card(t('شريط الأرقام (الصفحة الرئيسية)'), U.list(s.stats, (st, i) => h('div', { class: 'row2' }, U.field(t('الرقم/الكلمة'), U.inp(s, 'stats.' + i + '.n', { maxlength: 12 })), U.field(t('النص (عربي)'), U.inp(s, 'stats.' + i + '.ar', { dir: 'rtl', maxlength: 60 })), U.field(t('النص (إنجليزي)'), U.inp(s, 'stats.' + i + '.en', { dir: 'ltr', maxlength: 60 })), U.field(t('النص (فرنسي)'), U.inp(s, 'stats.' + i + '.fr', { dir: 'ltr', maxlength: 60 }))), () => ({ n: '', ar: '', en: '', fr: '' }), { addLabel: t('إضافة رقم'), max: 6, empty: t('لا توجد عناصر') }),
      h('p', { class: 'hint', text: t('اكتب أرقامًا حقيقية فقط؛ لا تعرض أرقامًا تجريبية على أنها حقيقية.') })));
    root.appendChild(U.card(t('فيديو العرض (اختياري)'), U.row(U.media(s, 'demo_video', { label: t('الفيديو'), kind: 'video' }), U.media(s, 'demo_poster', { label: t('غلاف الفيديو') }))));
    root.appendChild(U.card('🔌 ' + t('عنوان Portal API'), U.field(t('عنوان الخادم (https://… فقط)'), U.inp(s, 'api_url', { dir: 'ltr', type: 'url', placeholder: 'https://api.whsto.com' }), t('الموقع الثابت على GitHub Pages يرسل إليه نموذج التواصل والإحصاءات، ويفتح منه زر /admin. اتركه فارغًا إن لم يُنشر الخادم بعد: يعمل النموذج حينها عبر البريد ولا تُجمع إحصاءات.')),
      h('p', { class: 'hint', text: t('لا تضع هنا عنوان whsto.com نفسه، ولا أي مفتاح أو كلمة مرور: هذا العنوان عام ويظهر في صفحات الموقع.') })));
    if (canW) root.appendChild(U.savebar(async () => { await json('PUT', '/api/admin/site', { theme: s.theme, home_sections: s.home_sections, stats: s.stats, demo_video: s.demo_video || '', demo_poster: s.demo_poster || '', api_url: String(s.api_url || '').trim() }); A.toast(t('تم الحفظ في المسودة — انشر ليراه الزوار')); }, t('حفظ')));
    return root;
  }, 'content:read');

  // ------------------------------------------------------------------ SEO
  A.route('/content/seo', async () => {
    const { draft } = await loadDraft(); const meta = A.clone(draft.meta || {});
    const names = { home: 'الصفحة الرئيسية', contact: 'صفحة التواصل', legal: 'صفحة السياسات' };
    const root = h('div', { class: 'page' }, U.head('SEO', h('a', { class: 'btn', href: '#/content' }, '← ' + t('محتوى الموقع'))));
    for (const p of ['home', 'contact', 'legal']) { meta[p] = meta[p] || { title: { ar: '', en: '' }, description: { ar: '', en: '' } }; root.appendChild(U.card(t(names[p]), U.bi(t('عنوان الصفحة (Title)'), meta, p + '.title'), U.bi(t('وصف الصفحة (Description)'), meta, p + '.description', { area: true, rows: 2 }))); }
    root.appendChild(h('p', { class: 'hint', text: t('عناوين ووصف صفحات التطبيقات والصفحات القانونية تُعدَّل من صفحة كل تطبيق/وثيقة.') }));
    if (A.can('content:write')) root.appendChild(U.savebar(async () => { await json('PUT', '/api/admin/meta', meta); A.toast(t('تم الحفظ في المسودة — انشر ليراه الزوار')); }, t('حفظ')));
    return root;
  }, 'content:read');

  // ------------------------------------------------------------------ buttons manager
  const PL = { hero: 'أعلى الصفحة (Hero)', apps: 'قسم التطبيقات', support: 'قسم الدعم', main: 'صفحة التواصل', footer: 'التذييل', bottom: 'أسفل صفحة التطبيق' };
  const KIND_L = { download: 'تنزيل', try: 'تجربة', site: 'موقع', support: 'دعم', details: 'تفاصيل', custom: 'مخصص' };
  const TOKENS = [['{{contact.email_link}}', 'رابط البريد (mailto)'], ['{{contact.whatsapp_link}}', 'رابط واتساب'], ['{{contact.tiktok}}', 'رابط TikTok'], ['{{contact.instagram}}', 'رابط Instagram'], ['{{contact.facebook}}', 'رابط Facebook']];
  const scopeLabel = (s, apps) => (s.startsWith('app:') ? t('تطبيق') + ': ' + ((apps.find(a => a.id === s.slice(4)) || {}).name || s.slice(4)) : s === 'home' ? t('الصفحة الرئيسية') : s === 'contact' ? t('صفحة التواصل') : t('كل الصفحات (التذييل)'));
  A.route('/buttons', async ({ query }) => {
    const [bt, ct] = await Promise.all([json('GET', '/api/admin/buttons'), loadDraft()]);
    const apps = ct.draft.apps, PLC = ct.constants.placements; const canW = A.can('content:write');
    const scopes = ['home', 'contact', 'global'].concat(apps.map(a => 'app:' + a.id));
    const sel = h('select', { 'aria-label': t('تصفية') }, h('option', { value: '', text: t('كل الأزرار') }), scopes.map(s => h('option', { value: s, text: scopeLabel(s, apps) }))); sel.value = query.scope || '';
    sel.addEventListener('change', () => A.go('#/buttons' + (sel.value ? '?scope=' + encodeURIComponent(sel.value) : '')));
    const items = bt.items.filter(b => !query.scope || b.scope === query.scope).sort((a, b) => a.scope.localeCompare(b.scope) || a.placement.localeCompare(b.placement) || a.order - b.order);
    const root = h('div', { class: 'page' }, U.head(t('الأزرار والروابط'), sel, canW ? U.btn('＋ ' + t('إضافة زر'), () => openEditor(null), 'pri') : null));
    root.appendChild(h('p', { class: 'hint', text: t('أزرار تنزيل APK وGoogle Play تُنشأ تلقائيًا من صفحة التطبيق. هنا الأزرار الإضافية (تواصل، موقع، تفاصيل…). استخدم الروابط الديناميكية لتتبع البريد وواتساب المضبوطَين في صفحة التواصل.') }));
    const siblings = b => bt.items.filter(x => x.scope === b.scope && x.placement === b.placement).sort((p, q) => p.order - q.order);
    async function move(b, d) {
      const g = siblings(b); const i = g.findIndex(x => x.id === b.id), j = i + d; if (j < 0 || j >= g.length) return;
      g.splice(j, 0, g.splice(i, 1)[0]);
      try { await json('POST', '/api/admin/buttons/reorder', { ids: g.map(x => x.id) }); A.render(); } catch (e) { A.err(e); }
    }
    root.appendChild(U.card(null, U.table([t('الزر'), t('المكان'), t('الرابط'), t('الحالة'), ''], items.map(b => [
      h('div', null, h('b', { text: (b.icon ? b.icon + ' ' : '') + (b.label[A.lang === 'ar' ? 'ar' : 'en'] || b.label.ar || b.label.en) }), h('div', { class: 'muted', text: b.label.ar + ' / ' + b.label.en })),
      h('div', null, scopeLabel(b.scope, apps), h('div', { class: 'muted', text: t(PL[b.placement] || b.placement) })),
      h('span', { class: 'mono', dir: 'ltr', text: b.url }),
      h('div', { class: 'app-chips' }, b.enabled ? U.chip(t('مفعّل'), 'ok') : U.chip(t('معطّل'), 'mut'), b.primary ? U.chip(t('رئيسي'), '') : null, b.mode === 'new' ? U.chip(t('نافذة جديدة'), 'mut') : null),
      canW ? h('div', { class: 'app-act' }, U.btn('✏️', () => openEditor(b), 'sm', { 'aria-label': t('تعديل') }), U.btn('↑', () => move(b, -1), 'sm ghost', { 'aria-label': t('أعلى') }), U.btn('↓', () => move(b, 1), 'sm ghost', { 'aria-label': t('أسفل') }), U.btn('🗑', () => delItem(t('الزر'), '/api/admin/buttons', b.id), 'sm danger', { 'aria-label': t('حذف') })) : ''
    ]))));
    function openEditor(b) {
      const o = b ? A.clone(b) : { scope: query.scope || 'home', placement: '', label: { ar: '', en: '' }, icon: '', url: '', mode: 'same', enabled: true, primary: false, kind: 'custom', order: 50 };
      const base = s => (s.startsWith('app:') ? 'app' : s);
      const plSel = h('select'); const urlIn = U.inp(o, 'url', { dir: 'ltr', placeholder: 'https://… | /contact/ | {{contact.whatsapp_link}}' });
      const fillPl = () => { const list = PLC[base(o.scope)] || []; A.clear(plSel); list.forEach(p => plSel.appendChild(h('option', { value: p, text: t(PL[p] || p) }))); if (!list.includes(o.placement)) o.placement = list[0]; plSel.value = o.placement; };
      const scSel = h('select', null, scopes.map(s => h('option', { value: s, text: scopeLabel(s, apps) }))); scSel.value = o.scope; scSel.addEventListener('change', () => { o.scope = scSel.value; o.placement = ''; fillPl(); });
      plSel.addEventListener('change', () => { o.placement = plSel.value; }); fillPl();
      const tokSel = h('select', null, h('option', { value: '', text: t('إدراج رابط ديناميكي…') }), TOKENS.map(x => h('option', { value: x[0], text: t(x[1]) }))); tokSel.addEventListener('change', () => { if (tokSel.value) { o.url = tokSel.value; urlIn.value = tokSel.value; tokSel.value = ''; } });
      editModal({
        title: b ? t('تعديل الزر') : t('زر جديد'), obj: o, wide: true,
        build: () => h('div', { class: 'list-c' }, U.row(U.field(t('الصفحة/النطاق'), scSel), U.field(t('المكان داخل الصفحة'), plSel)), U.bi(t('نص الزر'), o, 'label'),
          U.row(U.field(t('أيقونة (إيموجي، اختياري)'), U.inp(o, 'icon', { maxlength: 8 })), U.field(t('النوع'), U.sel(o, 'kind', Object.keys(KIND_L).map(k => ({ v: k, l: t(KIND_L[k]) }))))), U.field(t('الرابط'), urlIn, t('https://… أو /صفحة/ أو mailto: أو tel:')), tokSel,
          U.row(U.field(t('طريقة الفتح'), U.sel(o, 'mode', [{ v: 'same', l: t('نفس النافذة') }, { v: 'new', l: t('نافذة جديدة') }])), U.field(t('الترتيب'), U.num(o, 'order', { min: 0, max: 999 }))),
          h('div', { class: 'checks' }, U.chk(o, 'enabled', t('مفعّل')), U.chk(o, 'primary', t('زر رئيسي (بارز)')))),
        save: x => (b ? json('PUT', '/api/admin/buttons/' + encodeURIComponent(b.id), x) : json('POST', '/api/admin/buttons', x))
      });
    }
    return root;
  }, 'content:read');

  // ------------------------------------------------------------------ contact & social
  const WA_OK = v => !v || /^https:\/\/(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\/[^\s<>"']+$/i.test(v) || /^\+?[\d\s()-]{6,20}$/.test(v);
  const waLink = v => (!v ? '' : /^https?:/i.test(v) ? v : 'https://wa.me/' + v.replace(/\D/g, ''));
  A.route('/contact', async () => {
    const [cr, pub] = await Promise.all([loadDraft(), fetch('/api/public/site-contact', { cache: 'no-store' }).then(r => r.json()).catch(() => null)]);
    const site = cr.draft.site; const c = Object.assign({ email: '', whatsapp: '', tiktok: '', instagram: '', facebook: '' }, site.contact || {});
    const canW = A.can('content:write'), canP = A.can('content:publish');
    const root = h('div', { class: 'page' }, U.head(t('البريد والواتساب والشبكات'), U.btn('👁 ' + t('معاينة المسودة'), () => openPv('/contact/'), '')));
    root.appendChild(h('p', { class: 'hint', text: t('قيمة واحدة تتحدّث في كل مكان: الصفحة الرئيسية، صفحة التواصل، التذييل، قسم الدعم، أزرار واتساب والبريد في صفحات التطبيقات، ونقطة /api/public/site-contact التي يقرأها التطبيق.') }));
    const live = h('div', { class: 'sub-card' });
    const drawLive = () => {
      A.clear(live); live.appendChild(h('b', { text: t('المنشور حاليًا على الموقع') }));
      if (!pub || !pub.ok) live.appendChild(h('p', { class: 'muted', text: t('تعذّر قراءة القيم المنشورة.') }));
      else live.appendChild(h('dl', { class: 'kv' }, [['Email', pub.email], ['WhatsApp', pub.whatsapp], ['TikTok', pub.tiktok], ['Instagram', pub.instagram], ['Facebook', pub.facebook]].map(r => [h('dt', { text: r[0] }), h('dd', { dir: 'ltr', text: r[1] || '—' })])));
    };
    drawLive();
    const tests = h('div', { class: 'quick' });
    const drawTests = () => { A.clear(tests); if (c.email) tests.appendChild(h('a', { class: 'btn sm', href: 'mailto:' + c.email }, '✉️ ' + t('اختبار البريد'))); const w = waLink(c.whatsapp); if (w) tests.appendChild(h('a', { class: 'btn sm', href: w, target: '_blank', rel: 'noopener' }, '💬 ' + t('اختبار واتساب'))); };
    drawTests();
    const form = h('div', { class: 'list-c' },
      U.row(U.field(t('البريد الإلكتروني'), U.inp(c, 'email', { type: 'email', dir: 'ltr', placeholder: 'name@example.com', autocomplete: 'off' })), U.field(t('رقم واتساب'), U.inp(c, 'whatsapp', { dir: 'ltr', placeholder: '+33753490100', autocomplete: 'off' }), t('رقم دولي يبدأ بـ + أو رابط wa.me'))),
      U.row(U.field('TikTok', U.inp(c, 'tiktok', { dir: 'ltr', placeholder: 'https://www.tiktok.com/@…' })), U.field('Instagram', U.inp(c, 'instagram', { dir: 'ltr', placeholder: 'https://www.instagram.com/…' })), U.field('Facebook', U.inp(c, 'facebook', { dir: 'ltr', placeholder: 'https://www.facebook.com/…' }))));
    form.addEventListener('input', drawTests);
    root.appendChild(U.card(t('قنوات التواصل الرسمية'), live, form, tests, h('p', { class: 'hint', text: t('اترك الحقل فارغًا لإخفاء القناة من الموقع بالكامل. لا تضع بريدًا أو رقمًا غير حقيقي.') })));
    const check = () => {
      if (c.email && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(c.email.trim())) throw new Error(t('البريد الإلكتروني غير صالح'));
      if (!WA_OK(c.whatsapp.trim())) throw new Error(t('واتساب: أدخل رقمًا دوليًا (+33…) أو رابط wa.me'));
    };
    const save = async () => { check(); const body = {}; for (const k of Object.keys(c)) body[k] = String(c[k] || '').trim(); await json('PUT', '/api/admin/site', { contact: body }); };
    if (canW) {
      const pubBtn = canP ? U.btn('🚀 ' + t('حفظ ونشر الآن'), async ev => {
        const b = ev.currentTarget; b.disabled = true;
        try {
          check(); const before = (await loadDraft()).dirty;
          const ok = await A.confirm(before ? t('سيُنشر هذا التعديل مع كل التغييرات الأخرى غير المنشورة في المسودة. متابعة؟') : t('سيظهر التعديل للزوار فورًا. متابعة؟'), { ok: t('نشر الآن') });
          if (ok) { await save(); await json('POST', '/api/admin/publish', { confirm: true }); A.setDirty(false); A.toast(t('تم الحفظ والنشر — القيم الجديدة ظاهرة الآن في الموقع')); A.render(); }
        } catch (e) { A.err(e); }
        b.disabled = false;
      }, 'pri') : null;
      root.appendChild(U.savebar(async () => { await save(); A.toast(t('تم الحفظ في المسودة — انشر ليراه الزوار')); }, t('حفظ في المسودة'), pubBtn));
    }
    return root;
  }, 'content:read');

  // ------------------------------------------------------------------ news + banners
  A.route('/news', async ({ query }) => {
    const tab = query.tab === 'banners' ? 'banners' : 'news'; const canW = A.can('content:write');
    const root = h('div', { class: 'page' });
    root.appendChild(U.tabs([{ id: 'news', label: t('الأخبار') }, { id: 'banners', label: t('أشرطة الإعلان') }], tab, id => '#/news?tab=' + id));
    if (tab === 'news') {
      const r = await json('GET', '/api/admin/news'); const items = r.items.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
      root.appendChild(U.head(t('الأخبار'), canW ? U.btn('＋ ' + t('إضافة خبر'), () => openNews(null), 'pri') : null));
      root.appendChild(h('p', { class: 'hint', text: t('تظهر الأخبار المنشورة في قسم «الأخبار» بالصفحة الرئيسية، ويُخفى القسم تلقائيًا إذا لم توجد أخبار.') }));
      root.appendChild(U.card(null, U.table([t('الخبر'), t('التاريخ'), t('الحالة'), ''], items.map(n => [h('div', null, h('b', { text: n.title[A.lang === 'ar' ? 'ar' : 'en'] || n.title.ar || n.title.en }), h('div', { class: 'muted', text: n.label })), n.date || '—', n.published ? U.chip(t('منشور'), 'ok') : U.chip(t('مخفي'), 'mut'),
        canW ? h('div', { class: 'app-act' }, U.btn('✏️', () => openNews(n), 'sm', { 'aria-label': t('تعديل') }), U.btn('🗑', () => delItem(t('الخبر'), '/api/admin/news', n.id), 'sm danger', { 'aria-label': t('حذف') })) : ''
      ]))));
      function openNews(n) {
        const o = n ? A.clone(n) : { label: '', date: U.today(), title: { ar: '', en: '' }, items: [], published: true };
        editModal({ title: n ? t('تعديل الخبر') : t('خبر جديد'), obj: o, wide: true,
          build: () => h('div', { class: 'list-c' }, U.row(U.field(t('الوسم (مثال: ديسمبر 2026)'), U.inp(o, 'label', { maxlength: 40 })), U.field(t('التاريخ'), U.inp(o, 'date', { type: 'date' }))), U.bi(t('العنوان'), o, 'title'),
            h('div', { class: 'fld' }, h('span', { class: 'lbl', text: t('نقاط الخبر') }), U.list(o.items, (it, i) => U.bi('', o, 'items.' + i), () => ({ ar: '', en: '' }), { addLabel: t('إضافة نقطة'), max: 10 })), U.chk(o, 'published', t('منشور (ظاهر في الموقع بعد النشر)'))),
          save: x => (n ? json('PUT', '/api/admin/news/' + encodeURIComponent(n.id), x) : json('POST', '/api/admin/news', x)) });
      }
    } else {
      const r = await json('GET', '/api/admin/banners'); const items = r.items;
      root.appendChild(U.head(t('أشرطة الإعلان'), canW ? U.btn('＋ ' + t('إضافة شريط'), () => openBn(null), 'pri') : null));
      root.appendChild(h('p', { class: 'hint', text: t('شريط يظهر أعلى كل صفحات الموقع خلال الفترة المحددة (اختيارية).') }));
      const SL = { info: 'معلومة', warn: 'تنبيه', ok: 'نجاح' };
      root.appendChild(U.card(null, U.table([t('النص'), t('الفترة'), t('النمط'), t('الحالة'), ''], items.map(b => [b.text[A.lang === 'ar' ? 'ar' : 'en'] || b.text.ar || b.text.en, (b.from || '…') + ' → ' + (b.to || '…'), t(SL[b.style] || b.style), b.enabled ? U.chip(t('مفعّل'), 'ok') : U.chip(t('معطّل'), 'mut'),
        canW ? h('div', { class: 'app-act' }, U.btn('✏️', () => openBn(b), 'sm', { 'aria-label': t('تعديل') }), U.btn('🗑', () => delItem(t('الشريط'), '/api/admin/banners', b.id), 'sm danger', { 'aria-label': t('حذف') })) : ''
      ]))));
      function openBn(b) {
        const o = b ? A.clone(b) : { text: { ar: '', en: '' }, url: '', enabled: true, from: '', to: '', style: 'info' };
        editModal({ title: b ? t('تعديل الشريط') : t('شريط جديد'), obj: o,
          build: () => h('div', { class: 'list-c' }, U.bi(t('نص الشريط'), o, 'text'), U.field(t('رابط (اختياري)'), U.inp(o, 'url', { dir: 'ltr' })), U.row(U.field(t('من تاريخ'), U.inp(o, 'from', { type: 'date' })), U.field(t('إلى تاريخ'), U.inp(o, 'to', { type: 'date' })), U.field(t('النمط'), U.sel(o, 'style', Object.keys(SL).map(k => ({ v: k, l: t(SL[k]) }))))), U.chk(o, 'enabled', t('مفعّل'))),
          save: x => (b ? json('PUT', '/api/admin/banners/' + encodeURIComponent(b.id), x) : json('POST', '/api/admin/banners', x)) });
      }
    }
    return root;
  }, 'content:read');
})();

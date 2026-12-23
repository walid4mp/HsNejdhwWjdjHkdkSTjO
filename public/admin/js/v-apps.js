/* WHSTO admin — apps manager (list + editor) */
(function () {
  'use strict';
  const A = window.A, h = A.h, t = A.t, U = A.ui;

  const CARD_CLASSES = [['def', 'افتراضي (بنفسجي/أزرق)'], ['wdn', 'WIRDAN (زمردي/ذهبي/عاجي)'], ['tik', 'TIKBOZ (وردي/بنفسجي)'], ['soc', 'أخضر/أزرق'], ['kwn', 'ذهبي/بنفسجي'], ['sw', 'أخضر/ذهبي'], ['wr', 'أحمر/برتقالي']];
  const stateChip = s => (s === 'new' ? U.chip(t('جديد — لم يُنشر'), 'warn') : s === 'changed' ? U.chip(t('معدَّل — لم يُنشر'), 'warn') : U.chip(t('منشور'), 'ok'));
  const blank = () => ({
    slug: '', url_mode: 'apps', name: '', tagline: { ar: '', en: '' }, sub: { ar: '', en: '' }, description: { ar: '', en: '' }, bullets: [], category: { ar: '', en: '', fr: '' }, theme: { c1: '', c2: '' }, platforms: ['android'], website_url: '', version: '',
    status: { ar: '', en: '' }, icon: '', poster: '', card_image: '', og_image: '', screenshots: [], video: '', video_poster: '', apk_url: '', play_url: '',
    show_download: true, show: true, featured: false, order: 99, card_class: 'def', features: [], note: { ar: '', en: '' }, seo: { title: { ar: '', en: '' }, description: { ar: '', en: '' } }
  });
  const publicHref = a => U.publicPath(a);
  const pvHref = a => '/preview' + U.publicPath(a);
  const loadApps = async () => (await A.api('GET', '/api/admin/apps')).apps;
  const strip = a => { const o = A.clone(a); delete o._state; delete o._path; delete o._docs; return o; };

  // ------------------------------------------------------------------ list
  A.route('/apps', async () => {
    const apps = await loadApps();
    let dl = {}; if (A.can('stats:read')) { try { dl = (await A.api('GET', '/api/admin/stats?days=0')).dl || {}; } catch (e) { dl = {}; } }
    const root = h('div', { class: 'page' });
    const grid = h('div', { class: 'app-grid' });
    const sorted = () => apps.slice().sort((x, y) => x.order - y.order);
    const draw = () => {
      A.clear(grid);
      const list = sorted();
      if (!list.length) grid.appendChild(U.empty(t('لا توجد تطبيقات بعد. أضف أول تطبيق.')));
      list.forEach((a, i) => {
        const ic = h('div', { class: 'app-ic' }, a.icon ? h('img', { src: a.icon, alt: '' }) : '📱');
        const chips = h('div', { class: 'app-chips' }, stateChip(a._state), a.show === false ? U.chip(t('مخفي'), 'mut') : U.chip(t('ظاهر'), 'ok'), a.featured ? U.chip('⭐ ' + t('مميز'), '') : null,
          a.version ? U.chip('v' + a.version, 'mut') : null, a.apk_url ? U.chip('APK', 'mut') : null, a.play_url ? U.chip('Google Play', 'mut') : null,
          dl[a.slug] ? U.chip('⬇ ' + A.fmtNum(dl[a.slug].n), 'mut') : null);
        const act = h('div', { class: 'app-act' });
        if (A.can('content:write')) {
          act.append(h('a', { class: 'btn sm pri', href: '#/apps/' + encodeURIComponent(a.id) }, '✏️ ' + t('تعديل')),
            U.btn('👁 ' + t('معاينة'), () => U.open(pvHref(a)), 'sm'),
            U.btn(a.show === false ? t('إظهار') : t('إخفاء'), async () => {
              try { const o = strip(a); o.show = a.show === false; await A.api('PUT', '/api/admin/apps/' + encodeURIComponent(a.id), o); A.toast(o.show ? t('أصبح التطبيق ظاهرًا في المسودة') : t('أُخفي التطبيق في المسودة')); A.render(); } catch (e) { A.err(e); }
            }, 'sm'),
            U.btn('↑', () => move(a, -1), 'sm ghost', { disabled: i === 0 ? true : null, 'aria-label': t('أعلى') }),
            U.btn('↓', () => move(a, 1), 'sm ghost', { disabled: i === list.length - 1 ? true : null, 'aria-label': t('أسفل') }),
            U.btn('🗑', () => del(a), 'sm danger', { 'aria-label': t('حذف') }));
        }
        grid.appendChild(h('article', { class: 'app-card' + (a.show === false ? ' hiddenapp' : ''), data: { id: a.id } },
          h('div', { class: 'app-top' }, ic, h('div', null, h('h3', { text: a.name }), h('small', { text: a._path }))), chips,
          a.tagline && (a.tagline.ar || a.tagline.en) ? h('p', { class: 'muted', text: a.tagline[A.lang === 'ar' ? 'ar' : 'en'] || a.tagline.ar || a.tagline.en }) : null, act));
      });
    };
    async function move(a, d) {
      const list = sorted(); const i = list.indexOf(a); const j = i + d; if (j < 0 || j >= list.length) return;
      list.splice(j, 0, list.splice(i, 1)[0]);
      try { await A.api('POST', '/api/admin/apps/reorder', { ids: list.map(x => x.id) }); A.toast(t('تم حفظ الترتيب في المسودة')); A.render(); } catch (e) { A.err(e); }
    }
    async function del(a) {
      const ok = await A.confirm(t('سيُحذف التطبيق «{n}» مع أزراره المخصصة وصفحاته القانونية من المسودة. لن يختفي من الموقع العام حتى تنشر التغييرات، ويمكن استعادته من النسخ السابقة. متابعة؟', { n: a.name }), { danger: true, ok: t('حذف التطبيق') });
      if (!ok) return;
      try { await A.api('DELETE', '/api/admin/apps/' + encodeURIComponent(a.id)); A.toast(t('تم الحذف من المسودة')); A.render(); } catch (e) { A.err(e); }
    }
    root.appendChild(U.head(t('التطبيقات'), A.can('content:write') ? h('a', { class: 'btn pri', href: '#/apps/new' }, '＋ ' + t('إضافة تطبيق')) : null));
    root.appendChild(h('p', { class: 'hint', text: t('التعديلات تُحفظ في «مسودة» لا يراها الزوار إلا بعد الضغط على «نشر» من صفحة النشر. التطبيقات المميزة تظهر أولًا في الموقع.') }));
    draw(); root.appendChild(grid);
    return root;
  });

  // ------------------------------------------------------------------ editor
  const editor = async ({ params }) => {
    const isNew = params.id === undefined;
    let a, state = 'new', docs = {};
    if (isNew) a = blank();
    else {
      const apps = await loadApps(); const found = apps.find(x => x.id === params.id);
      if (!found) throw new Error(t('التطبيق غير موجود'));
      a = strip(found); state = found._state; docs = found._docs || {};
    }
    const canW = A.can('content:write');
    const root = h('div', { class: 'page' });
    root.appendChild(U.head(isNew ? t('تطبيق جديد') : t('تعديل التطبيق') + ': ' + a.name,
      h('a', { class: 'btn', href: '#/apps' }, '← ' + t('كل التطبيقات')),
      !isNew ? U.btn('👁 ' + t('معاينة المسودة'), () => U.open(pvHref(a)), '') : null,
      !isNew && state !== 'new' ? U.btn('🌐 ' + t('الصفحة المنشورة'), () => U.open(publicHref(a)), '') : null));
    if (!canW) root.appendChild(h('div', { class: 'banner warn' }, t('صلاحيتك للقراءة فقط.')));

    // --- basics
    const slugIn = U.inp(a, 'slug', { dir: 'ltr', placeholder: 'my-app', autocapitalize: 'off', spellcheck: 'false' });
    a.category = a.category && typeof a.category === 'object' ? a.category : { ar: a.category || '', en: a.category || '', fr: a.category || '' };
    a.theme = Object.assign({ c1: '', c2: '' }, a.theme || {}); a.platforms = Array.isArray(a.platforms) ? a.platforms : [];
    const PLATF = [['android', 'Android'], ['ios', 'iOS'], ['web', 'Web']];
    const colorField = (label, k) => {
      const pick = h('input', { type: 'color', 'aria-label': label }); pick.value = a.theme[k] || '#7029d9';
      const txt = h('input', { type: 'text', dir: 'ltr', maxlength: 7, placeholder: t('تلقائي'), 'aria-label': label + ' (HEX)' }); txt.value = a.theme[k] || '';
      pick.addEventListener('input', () => { a.theme[k] = pick.value; txt.value = pick.value; A.setDirty(true); });
      txt.addEventListener('input', () => { const v = txt.value.trim(); a.theme[k] = /^#[0-9a-f]{6}$/i.test(v) ? v : ''; if (a.theme[k]) pick.value = v; A.setDirty(true); });
      return U.field(label, h('div', { class: 'quick' }, pick, txt));
    };
    const urlHint = h('small', { class: 'hint' });
    const drawUrl = () => { urlHint.textContent = t('عنوان الصفحة') + ': ' + (a.url_mode === 'root' ? '/' : '/apps/') + (a.slug || '…') + '/'; };
    slugIn.addEventListener('input', drawUrl);
    const modeSel = U.sel(a, 'url_mode', [{ v: 'apps', l: t('داخل /apps/ (موصى به)') }, { v: 'root', l: t('في الجذر /اسم-التطبيق/') }]); modeSel.addEventListener('change', drawUrl);
    drawUrl();
    root.appendChild(U.card(t('البيانات الأساسية'),
      U.row(U.field(t('اسم التطبيق'), U.inp(a, 'name', { maxlength: 60 })), U.field(t('الرابط (slug)'), slugIn, isNew ? t('أحرف إنجليزية صغيرة وأرقام وشرطات.') : t('تغيير الرابط يُبقي القديم محوَّلًا (301) تلقائيًا.'))),
      U.row(U.field(t('شكل الرابط'), modeSel, ''), U.field(t('رقم الإصدار'), U.inp(a, 'version', { dir: 'ltr', maxlength: 20, placeholder: '1.0.0' }))),
      urlHint,
      U.bi(t('التصنيف'), a, 'category', { ph: t('مثال: تواصل اجتماعي') }),
      U.bi(t('حالة التطبيق (شارة على البطاقة)'), a, 'status', { ph: t('مثال: متاح الآن') }),
      U.row(U.field(t('ألوان البطاقة'), U.sel(a, 'card_class', CARD_CLASSES.map(c => ({ v: c[0], l: t(c[1]) })))), U.field(t('الترتيب (رقم أصغر = أولًا)'), U.num(a, 'order', { min: 0, max: 999 }))),
      U.row(colorField(t('لون العالم الأول'), 'c1'), colorField(t('لون العالم الثاني'), 'c2')),
      h('p', { class: 'hint', text: t('ألوان «عالم» التطبيق في صفحة التطبيقات وصفحته الخاصة. اتركها فارغة لاستخدام ألوان البطاقة.') }),
      U.row(U.field(t('الموقع الرسمي للتطبيق (اختياري)'), U.inp(a, 'website_url', { dir: 'ltr', type: 'url', placeholder: 'https://…' }))),
      h('div', { class: 'checks', role: 'group', 'aria-label': t('المنصات') }, h('span', { class: 'lbl', text: t('المنصات') }), PLATF.map(([k, l]) => { const o = { on: (a.platforms || []).includes(k) }; return U.chk(o, 'on', l, v => { a.platforms = (a.platforms || []).filter(x => x !== k); if (v) a.platforms.push(k); }); })),
      h('div', { class: 'checks' }, U.chk(a, 'show', t('إظهار التطبيق في الموقع')), U.chk(a, 'featured', t('تطبيق مميز (يظهر أولًا)')), U.chk(a, 'show_download', t('إظهار زر تنزيل APK')))));

    // --- texts
    root.appendChild(U.card(t('النصوص'),
      U.bi(t('الوصف المختصر (بطاقة + أعلى الصفحة)'), a, 'tagline'), U.bi(t('عنوان فرعي'), a, 'sub'),
      U.bi(t('الوصف الكامل'), a, 'description', { area: true, rows: 5 }),
      h('div', { class: 'fld' }, h('span', { class: 'lbl', text: t('نقاط مختصرة على بطاقة الصفحة الرئيسية') }),
        U.list(a.bullets, (it, i) => U.bi(t('نقطة') + ' ' + (i + 1), a, 'bullets.' + i), () => ({ ar: '', en: '' }), { addLabel: t('إضافة نقطة'), max: 8, empty: t('لا توجد نقاط') })),
      U.bi(t('ملاحظة أسفل الصفحة'), a, 'note', { area: true, rows: 2 })));

    // --- media
    root.appendChild(U.card(t('الصور والوسائط'),
      U.row(U.media(a, 'icon', { label: t('أيقونة التطبيق'), hint: t('مربعة، يُفضَّل 512×512') }), U.media(a, 'card_image', { label: t('صورة البطاقة (الصفحة الرئيسية)') })),
      U.row(U.media(a, 'poster', { label: t('صورة صفحة التطبيق (هاتف/ملصق)') }), U.media(a, 'og_image', { label: t('صورة المشاركة (OG) 1200×630') })),
      h('div', { class: 'fld' }, h('span', { class: 'lbl', text: t('لقطات الشاشة') }),
        U.list(a.screenshots, (s, i) => U.media(a, 'screenshots.' + i, { kind: 'image' }), () => '', { addLabel: t('إضافة لقطة'), max: 12, empty: t('لا توجد لقطات') })),
      U.row(U.media(a, 'video', { label: t('فيديو التطبيق'), kind: 'video', hint: 'MP4 / WebM' }), U.media(a, 'video_poster', { label: t('غلاف الفيديو') }))));

    // --- downloads
    const dlInfo = h('div', { class: 'sub-card' });
    const drawDl = () => {
      A.clear(dlInfo); dlInfo.appendChild(h('b', { text: t('ما سيراه الزائر') }));
      const rows = [];
      if (a.play_url) rows.push(['▶ Google Play', a.play_url]);
      if (a.apk_url && a.show_download !== false) rows.push(['⬇ APK', '/dl/' + (a.slug || '…')]);
      if (!rows.length) dlInfo.appendChild(h('p', { class: 'muted', text: t('لا توجد أزرار تنزيل: أضف رابط Google Play أو ارفع ملف APK.') }));
      else dlInfo.appendChild(h('dl', { class: 'kv' }, rows.map(r => [h('dt', { text: r[0] }), h('dd', { dir: 'ltr', text: r[1] })])));
    };
    root.appendChild(U.card(t('روابط التنزيل'),
      U.media(a, 'apk_url', { label: t('ملف APK'), kind: 'apk', hint: t('ارفع الملف هنا (يُحسب SHA-256 تلقائيًا) أو ألصق رابط https. يُحتسب كل تنزيل في الإحصاءات عبر /dl/.') }),
      U.field(t('رابط Google Play'), U.inp(a, 'play_url', { dir: 'ltr', placeholder: 'https://play.google.com/store/apps/details?id=…' }), t('يجب أن يبدأ بـ https://')),
      dlInfo));
    root.addEventListener('input', drawDl); root.addEventListener('change', drawDl); drawDl();

    // --- features
    root.appendChild(U.card(t('المميزات'),
      U.list(a.features, (f, i) => h('div', { class: 'list-c' }, U.field(t('أيقونة (إيموجي)'), U.inp(a, 'features.' + i + '.icon', { maxlength: 8, placeholder: '⚡' })), U.bi(t('العنوان'), a, 'features.' + i + '.title'), U.bi(t('الوصف'), a, 'features.' + i + '.desc', { area: true, rows: 2 })),
        () => ({ icon: '', title: { ar: '', en: '' }, desc: { ar: '', en: '' } }), { addLabel: t('إضافة ميزة'), max: 12, empty: t('لا توجد مميزات') })));

    // --- seo
    root.appendChild(U.card('SEO', U.bi(t('عنوان الصفحة (Title)'), a, 'seo.title'), U.bi(t('وصف الصفحة (Description)'), a, 'seo.description', { area: true, rows: 2 })));

    // --- buttons + legal (existing apps only)
    if (!isNew) {
      const legal = h('div', { class: 'quick' });
      for (const k of ['privacy', 'terms', 'delete-account', 'support']) {
        const key = a.id + ':' + k, label = k === 'privacy' ? t('سياسة الخصوصية') : k === 'terms' ? t('الشروط والأحكام') : t('حذف الحساب');
        legal.append(h('a', { class: 'btn', href: '#/content/docs/' + encodeURIComponent(key) }, (docs[k] ? '✏️ ' : '＋ ') + label), docs[k] ? U.chip(t('موجودة'), 'ok') : U.chip(t('غير موجودة'), 'mut'));
      }
      root.appendChild(U.card(t('الصفحات القانونية والأزرار'), legal,
        h('div', { class: 'quick' }, h('a', { class: 'btn', href: '#/buttons?scope=' + encodeURIComponent('app:' + a.id) }, '🔘 ' + t('أزرار مخصصة لهذا التطبيق')))));
    }

    if (canW) {
      const bar = U.savebar(async () => {
        let r;
        if (isNew) { r = await A.api('POST', '/api/admin/apps', a); A.toast(t('تمت إضافة التطبيق إلى المسودة')); A.setDirty(false); A.go('#/apps/' + encodeURIComponent(r.app.id)); return; }
        r = await A.api('PUT', '/api/admin/apps/' + encodeURIComponent(a.id), a); A.toast(t('تم الحفظ في المسودة — انشر ليراه الزوار'));
        if (r.app && r.app.slug !== a.slug) A.go('#/apps/' + encodeURIComponent(r.app.id)); else { Object.assign(a, r.app); }
      }, isNew ? t('إضافة التطبيق') : t('حفظ التعديلات'), U.btn(t('حفظ ثم معاينة'), async ev => {
        const b = ev.currentTarget; b.disabled = true;
        try {
          if (isNew) { const r = await A.api('POST', '/api/admin/apps', a); A.setDirty(false); A.toast(t('تمت إضافة التطبيق إلى المسودة')); U.open(pvHref(r.app)); A.go('#/apps/' + encodeURIComponent(r.app.id)); }
          else { const r = await A.api('PUT', '/api/admin/apps/' + encodeURIComponent(a.id), a); A.setDirty(false); Object.assign(a, r.app); A.toast(t('تم الحفظ في المسودة')); U.open(pvHref(r.app)); }
        } catch (e) { A.err(e); }
        b.disabled = false;
      }, ''));
      root.appendChild(bar);
    }
    return root;
  };
  A.route('/apps/new', editor, 'content:write');
  A.route('/apps/:id', editor, 'content:read');
})();

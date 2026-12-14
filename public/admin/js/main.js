/* WHSTO admin — bootstrap: server check, login, shell (sidebar / top bar / search / notifications / language), router start. */
(function () {
  'use strict';
  const A = window.A, h = A.h, t = A.t, U = A.ui;
  const app = document.getElementById('app');
  const NAV = [
    { path: '/', ic: '🏠', label: 'لوحة المعلومات' },
    { path: '/apps', ic: '📱', label: 'التطبيقات', perm: 'content:read' },
    { path: '/content', ic: '🧩', label: 'محتوى الموقع', perm: 'content:read' },
    { path: '/buttons', ic: '🔘', label: 'الأزرار والروابط', perm: 'content:read' },
    { path: '/contact', ic: '✉️', label: 'التواصل والشبكات', perm: 'content:read' },
    { path: '/news', ic: '📰', label: 'الأخبار والإعلانات', perm: 'content:read' },
    { path: '/media', ic: '🖼', label: 'مكتبة الوسائط', perm: 'content:read' },
    { path: '/publish', ic: '🚀', label: 'النشر والنسخ', perm: 'content:read' },
    { sep: true },
    { path: '/stats', ic: '📈', label: 'الإحصاءات', perm: 'stats:read' },
    { path: '/messages', ic: '📬', label: 'الرسائل', perm: 'messages:read', badge: 'unread' },
    { path: '/audit', ic: '🧾', label: 'سجل العمليات', perm: 'audit:read' },
    { path: '/users', ic: '👥', label: 'المستخدمون والأدوار', perm: 'users:manage' },
    { path: '/security', ic: '🛡', label: 'الأمان والأجهزة' },
    { path: '/account', ic: '🔐', label: 'حسابي' }
  ];
  let state = { unread: 0, dirty: false, seen: 0, items: [] };
  let timer = null, refreshT = null, els = {};

  let screen = '';
  document.addEventListener('click', e => { if (els.searchRes && !e.target.closest('.search')) els.searchRes.classList.add('hidden'); if (els.userPop && !e.target.closest('.usermenu')) els.userPop.classList.add('hidden'); if (els.bellPop && !e.target.closest('.bellwrap')) els.bellPop.classList.add('hidden'); });
  const removeBoot = () => { const b = document.getElementById('boot'); if (b) b.remove(); };
  const langSelect = cls => { const s = h('select', { 'aria-label': t('اللغة'), class: cls || '' }, [['ar', 'العربية'], ['fr', 'Français'], ['en', 'English']].map(l => h('option', { value: l[0], text: l[1] }))); s.value = A.lang; s.addEventListener('change', () => A.changeLang(s.value)); return h('div', { class: 'lang' }, s); };
  const logo = (big) => h('div', { class: big ? 'login-logo' : 'side-h' }, h('img', { src: '/assets/img/whsto-mark.svg', alt: 'WHSTO', width: 56, height: 32 }),
    big ? h('div', null, h('h1', { text: 'WHSTO' }), h('p', { text: t('لوحة التحكم') })) : h('div', null, h('b', { text: 'WHSTO' }), h('small', { text: t('لوحة التحكم') })));

  // ------------------------------------------------------------------ screens: diagnostics / setup / login
  function fatal(title, body, steps) {
    screen = 'fatal'; A.clear(app); removeBoot();
    app.appendChild(h('div', { class: 'fatal' }, h('div', { class: 'card' }, h('h2', { text: title }), h('p', { class: 'muted', text: body }), steps ? h('ol', null, steps.map(s => h('li', { text: s }))) : null,
      h('div', { class: 'quick' }, U.btn(t('إعادة المحاولة'), () => boot(), 'pri'), h('a', { class: 'btn', href: '/api/admin/health' }, t('فحص حالة الخادم'))), langSelect())));
  }
  function showLogin(msg) {
    screen = 'login'; stopPolling(); A.me = null; A.csrf = ''; A.clear(app); removeBoot(); A.applyLang();
    const err = h('div', { class: 'login-err hidden', role: 'alert' });
    const email = h('input', { type: 'email', name: 'email', autocomplete: 'username', dir: 'ltr', required: true, 'aria-label': t('البريد الإلكتروني') });
    const pw = h('input', { type: 'password', name: 'password', autocomplete: 'current-password', dir: 'ltr', required: true, 'aria-label': t('كلمة المرور') });
    const btn = h('button', { class: 'btn pri', type: 'submit' }, t('دخول'));
    const form = h('form', { class: 'login-box', novalidate: true }, logo(true), msg ? h('div', { class: 'login-info', text: msg }) : null, err, U.field(t('البريد الإلكتروني'), email), U.field(t('كلمة المرور'), pw), btn, langSelect());
    form.addEventListener('submit', async ev => {
      ev.preventDefault(); err.classList.add('hidden');
      if (!email.value.trim() || !pw.value) { err.textContent = t('أدخل البريد وكلمة المرور'); err.classList.remove('hidden'); return; }
      btn.disabled = true;
      try {
        const r = await A.api('POST', '/api/admin/login', { email: email.value.trim(), password: pw.value });
        if (r.twofa) { pw.value = ''; return showCode(r.ticket); }
        A.csrf = r.csrf; await loadMe(); showShell();
      } catch (e) {
        pw.value = '';
        err.textContent = e.data && e.data.code === 'locked' ? t('محاولات كثيرة. أعد المحاولة بعد {m} دقيقة', { m: Math.ceil((e.data.retryAfter || 60) / 60) }) : e.message;
        err.classList.remove('hidden'); btn.disabled = false; pw.focus();
      }
    });
    app.appendChild(h('div', { class: 'login' }, form)); email.focus();
  }
  // second step: a 6-digit code from the authenticator app, or one of the single-use recovery codes
  function showCode(ticket) {
    screen = 'login'; A.clear(app);
    const err = h('div', { class: 'login-err hidden', role: 'alert' });
    const code = h('input', { type: 'text', name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', dir: 'ltr', maxlength: 11, required: true, class: 'otp', 'aria-label': t('رمز التحقق'), placeholder: '123456' });
    const btn = h('button', { class: 'btn pri', type: 'submit' }, t('تحقق'));
    const form = h('form', { class: 'login-box', novalidate: true }, logo(true),
      h('div', { class: 'login-info', text: t('أدخل الرمز المكوّن من 6 أرقام من تطبيق المصادقة، أو أحد رموز الاسترداد.') }), err,
      U.field(t('رمز التحقق'), code), btn, h('a', { class: 'btn ghost', href: '#', on: { click: ev => { ev.preventDefault(); showLogin(); } } }, '← ' + t('رجوع')));
    form.addEventListener('submit', async ev => {
      ev.preventDefault(); err.classList.add('hidden');
      const v = code.value.replace(/\s+/g, ''); if (v.length < 6) { err.textContent = t('أدخل رمز التحقق'); err.classList.remove('hidden'); return; }
      btn.disabled = true;
      try {
        const r = await A.api('POST', '/api/admin/login/2fa', { ticket, code: v }); A.csrf = r.csrf;
        await loadMe(); showShell(); if (/^[a-z0-9]{5}-[a-z0-9]{5}$/i.test(v)) A.toast(t('استُخدم رمز استرداد. أنشئ رموزًا جديدة من «الأمان والأجهزة» إذا قاربت على النفاد.'));
      } catch (e) {
        if (e.data && (e.data.code === 'ticket' || e.data.code === 'locked')) return showLogin(e.message);
        code.value = ''; err.textContent = e.message; err.classList.remove('hidden'); btn.disabled = false; code.focus();
      }
    });
    app.appendChild(h('div', { class: 'login' }, form)); code.focus();
  }
  async function loadMe() { const me = await A.api('GET', '/api/admin/me'); A.me = me; A.csrf = me.csrf; return me; }

  // ------------------------------------------------------------------ shell
  function visibleNav() { if (A.me && A.me.must2fa) return NAV.filter(n => n.path === '/security' || n.path === '/account'); return NAV.filter(n => n.sep || !n.perm || A.can(n.perm)); }
  A.on2faRequired = () => { if (A.me) A.me.must2fa = true; if (screen === 'shell' && location.hash !== '#/security') { showShell(); } };
  A.markNav = path => {
    if (!els.nav) return;
    let best = null;
    for (const a of els.nav.querySelectorAll('a[data-path]')) { const p = a.dataset.path; const on = p === '/' ? path === '/' : path === p || path.startsWith(p + '/'); a.classList.toggle('on', on); if (on) { a.setAttribute('aria-current', 'page'); best = a; } else a.removeAttribute('aria-current'); }
    closeSide(); closePops();
    if (best) document.title = 'WHSTO — ' + best.textContent.replace(/\d+$/, '').trim();
  };
  const closeSide = () => { if (els.side) els.side.classList.remove('open'); if (els.scrim) els.scrim.classList.remove('show'); };
  const closePops = () => { for (const k of ['bellPop', 'userPop', 'searchRes']) if (els[k]) els[k].classList.add('hidden'); };

  function showShell() {
    screen = 'shell'; A.clear(app); removeBoot(); A.applyLang(); els = {};
    const u = A.me.user;
    els.nav = h('nav', { class: 'nav', 'aria-label': t('القائمة') }, visibleNav().map(n => n.sep ? h('div', { class: 'sep' }) : h('a', { href: '#' + n.path, data: { path: n.path } }, h('span', { class: 'ic', text: n.ic }), h('span', { text: t(n.label) }), n.badge ? h('span', { class: 'badge hidden', data: { badge: n.badge } }) : null)));
    els.side = h('aside', { class: 'side', id: 'side' }, logo(false), els.nav,
      h('div', { class: 'side-f' }, h('a', { href: '/', target: '_blank', rel: 'noopener' }, '🌐 ' + t('عرض الموقع')), A.can('content:read') ? h('a', { href: '/preview/', target: '_blank', rel: 'noopener' }, '👁 ' + t('معاينة المسودة')) : null));
    els.scrim = h('div', { class: 'scrim', on: { click: closeSide } });
    els.burger = h('button', { class: 'burger', type: 'button', 'aria-label': t('القائمة'), 'aria-controls': 'side', on: { click: () => { els.side.classList.toggle('open'); els.scrim.classList.toggle('show'); } } }, '☰');

    // search
    els.search = h('input', { type: 'search', placeholder: t('ابحث في التطبيقات والنصوص والرسائل…'), 'aria-label': t('بحث'), autocomplete: 'off' });
    els.searchRes = h('div', { class: 'search-res hidden', role: 'listbox' });
    let st = null;
    els.search.addEventListener('input', () => {
      clearTimeout(st); const q = els.search.value.trim();
      if (q.length < 2) { els.searchRes.classList.add('hidden'); return; }
      st = setTimeout(async () => {
        try {
          const r = await A.api('GET', '/api/admin/search?q=' + encodeURIComponent(q)); A.clear(els.searchRes);
          const TY = { app: 'تطبيق', text: 'نص', doc: 'صفحة قانونية', button: 'زر', message: 'رسالة', user: 'مدير' };
          if (!r.items.length) els.searchRes.appendChild(h('div', { class: 'pop-i muted', text: t('لا نتائج') }));
          for (const i of r.items) els.searchRes.appendChild(h('a', { href: i.hash, role: 'option', on: { click: () => { els.searchRes.classList.add('hidden'); els.search.value = ''; } } }, h('span', { class: 'st', text: t(TY[i.type] || i.type) }), h('span', { text: i.label }), h('small', { dir: 'ltr', text: i.sub || '' })));
          els.searchRes.classList.remove('hidden');
        } catch (e) { /* ignore search errors */ }
      }, 250);
    });
    els.search.addEventListener('keydown', e => { if (e.key === 'Escape') { els.searchRes.classList.add('hidden'); els.search.blur(); } });

    // publish chip
    els.chip = A.can('content:read') && !A.me.must2fa ? h('a', { class: 'pubchip clean', href: '#/publish' }, h('span', { class: 'i', text: '✅' }), h('span', { class: 't', text: t('منشور') })) : null;
    // bell
    els.bellN = h('span', { class: 'bell-n hidden' }); els.bellPop = h('div', { class: 'pop hidden' });
    els.bell = h('button', { class: 'iconbtn', type: 'button', 'aria-label': t('التنبيهات'), on: { click: e => { e.stopPropagation(); els.userPop.classList.add('hidden'); drawBell(); els.bellPop.classList.toggle('hidden'); } } }, '🔔', els.bellN);
    // user menu
    els.userPop = h('div', { class: 'pop hidden' }, h('div', { class: 'pop-h' }, h('span', { text: u.email, dir: 'ltr' })),
      h('a', { class: 'pop-i', href: '#/account', on: { click: () => els.userPop.classList.add('hidden') } }, '🔐 ' + t('حسابي')),
      h('a', { class: 'pop-i', href: '#', on: { click: ev => { ev.preventDefault(); logout(); } } }, '⏏ ' + t('تسجيل الخروج')));
    els.userBtn = h('button', { class: 'userbtn', type: 'button', 'aria-label': t('حسابي'), on: { click: e => { e.stopPropagation(); els.bellPop.classList.add('hidden'); els.userPop.classList.toggle('hidden'); } } }, h('span', { class: 'avatar', text: (u.name || u.email || '?').trim().charAt(0).toUpperCase() }), h('span', { class: 'nm', text: u.name }));
    const top = h('header', { class: 'top' }, els.burger, h('div', { class: 'search' }, els.search, els.searchRes), h('div', { class: 'top-r' }, els.chip, h('div', { class: 'bellwrap' }, els.bell, els.bellPop), langSelect(), h('div', { class: 'usermenu' }, els.userBtn, els.userPop)));
    const main = h('main', { id: 'main', tabindex: '-1' });
    app.appendChild(h('div', { class: 'shell' }, els.side, els.scrim, h('div', { class: 'wrap' }, top, main)));
    if (A.me.must2fa) history.replaceState(null, '', '#/security');
    else if (!location.hash || location.hash === '#') history.replaceState(null, '', '#/');
    A.noteHash(); A.render(); refreshState(); startPolling();
  }

  // ------------------------------------------------------------------ notifications / state
  function drawChip() {
    if (!els.chip) return;
    els.chip.classList.toggle('clean', !state.dirty);
    els.chip.firstChild.textContent = state.dirty ? '✏️' : '✅';
    els.chip.lastChild.textContent = state.dirty ? t('مسودة غير منشورة') : t('منشور');
    els.chip.title = state.dirty ? t('توجد تغييرات لم تُنشر بعد') : t('الموقع المنشور مطابق للمسودة');
  }
  function drawBadges() {
    const fresh = state.items.filter(i => i.ts > state.seen).length; const n = state.unread + fresh;
    if (els.bellN) { els.bellN.textContent = n > 99 ? '99+' : String(n); els.bellN.classList.toggle('hidden', !n); }
    for (const b of els.nav ? els.nav.querySelectorAll('[data-badge]') : []) { b.textContent = String(state.unread); b.classList.toggle('hidden', !state.unread); }
  }
  function drawBell() {
    if (!els.bellPop) return; A.clear(els.bellPop);
    els.bellPop.appendChild(h('div', { class: 'pop-h' }, h('span', { text: t('التنبيهات') }), h('button', { class: 'btn sm ghost', type: 'button', on: { click: async () => { try { await A.api('POST', '/api/admin/notifications/seen'); state.seen = Date.now(); drawBadges(); drawBell(); } catch (e) { /* ignore */ } } } }, t('تعليم الكل كمقروء'))));
    const b = h('div', { class: 'pop-b' });
    if (state.unread) b.appendChild(h('a', { class: 'pop-i', href: '#/messages' }, '📬 ' + t('رسائل جديدة: {n}', { n: state.unread })));
    if (state.dirty && A.can('content:read')) b.appendChild(h('a', { class: 'pop-i', href: '#/publish' }, '✏️ ' + t('توجد تغييرات غير منشورة')));
    for (const i of state.items) b.appendChild(h('div', { class: 'pop-i' }, A.actLabel(i.action) + (i.target ? ' — ' + i.target : ''), h('small', { text: (i.email || '') + ' · ' + A.fmtTime(i.ts) + (i.ts > state.seen ? ' • ' + t('جديد') : '') })));
    if (!b.firstChild) b.appendChild(h('div', { class: 'pop-i muted', text: t('لا توجد تنبيهات') }));
    els.bellPop.appendChild(b);
  }
  async function refreshState() {
    if (!A.me) return;
    if (A.me.must2fa) return;
    try { const r = await A.api('GET', '/api/admin/notifications'); state = { unread: r.unread || 0, dirty: !!r.dirty, seen: r.seen || 0, items: r.items || [] }; drawChip(); drawBadges(); } catch (e) { /* session errors are handled by onAuthLost */ }
  }
  A.refreshState = refreshState; A.refreshBell = refreshState;
  const startPolling = () => { stopPolling(); timer = setInterval(() => { if (!document.hidden) refreshState(); }, 60000); };
  const stopPolling = () => { if (timer) clearInterval(timer); timer = null; };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && A.me) refreshState(); });
  // refresh the draft chip / counters shortly after any change made through the API
  const rawApi = A.api;
  A.api = async function (method, path, body) { const r = await rawApi(method, path, body); if (method !== 'GET' && A.me && !/\/notifications\//.test(path)) { clearTimeout(refreshT); refreshT = setTimeout(refreshState, 350); } return r; };

  async function logout() {
    try { await A.api('POST', '/api/admin/logout'); } catch (e) { /* already signed out */ }
    A.setDirty(false); showLogin(t('تم تسجيل الخروج'));
  }
  A.onAuthLost = msg => { if (!A.me) return; A.setDirty(false); showLogin(typeof msg === 'string' ? msg : t('انتهت الجلسة، سجّل الدخول من جديد')); };
  A.changeLang = l => { A.setLang(l); if (screen === 'shell' && A.me) showShell(); else if (screen === 'fatal') boot(); else showLogin(); };

  // ------------------------------------------------------------------ boot
  async function boot() {
    A.applyLang();
    let health = null;
    try { const r = await fetch('/api/admin/health', { credentials: 'same-origin', headers: { Accept: 'application/json' } }); health = await r.json(); } catch (e) { health = null; }
    if (!health || health.server !== 'whsto') {
      return fatal(t('الخادم لا يستجيب كخادم WHSTO'), t('هذه الصفحة تعمل فقط على خادم Node الخاص بالموقع (وليس على استضافة ملفات ثابتة مثل GitHub Pages).'),
        [t('شغّل خادم Portal API (node server.js) على خدمة تدعم Node، بنطاق فرعي خاص به وليس whsto.com'), t('افتح لوحة التحكم من عنوان ذلك الخادم: /admin/'), t('افتح /api/admin/health يجب أن يعود JSON فيه "server":"whsto"')]);
    }
    if (health.needsSetup) {
      return fatal(t('لم يُنشأ حساب المالك بعد'), t('اضبط المتغيرات التالية في إعدادات الخادم (Environment) ثم أعد تشغيله. لا تضع كلمة المرور في أي ملف.'),
        (health.missing && health.missing.length ? health.missing : ['ADMIN_EMAIL', 'ADMIN_PASSWORD']).map(m => m + ' — ' + (m === 'ADMIN_PASSWORD' ? t('كلمة مرور قوية (10 أحرف فأكثر)') : t('بريد المالك لتسجيل الدخول'))));
    }
    if (health.authed === false) showLogin();                      // not signed in: skip the /me call that would log a 401 in the console
    else {
      try { await loadMe(); showShell(); }
      catch (e) { if (e.status === 401) showLogin(); else fatal(t('تعذّر الاتصال بالخادم'), e.message); }
    }
    if (health.dataWritable === false && A.me) A.toast(t('تحذير: مجلد البيانات غير قابل للكتابة — لن تُحفظ التعديلات. تحقق من تثبيت القرص الدائم (Disk).'), 'err');
  }
  boot();
})();

/* WHSTO admin — administrators (owner) and my account */
(function () {
  'use strict';
  const A = window.A, h = A.h, t = A.t, U = A.ui;
  const json = (m, p, b) => A.api(m, p, b);
  const ROLE_L = { owner: 'مالك (كل الصلاحيات)', editor: 'محرر (المحتوى والنشر)', moderator: 'مشرف (الرسائل والإحصاءات)' };
  const ROLE_D = { owner: 'إدارة المديرين، سجل العمليات، استعادة النسخ، حذف الرسائل، وكل ما يفعله المحرر والمشرف.', editor: 'تعديل التطبيقات والنصوص والأزرار والروابط والصور، ومعاينة المسودة، والنشر، وعرض الإحصاءات.', moderator: 'قراءة الرسائل وتعليمها كمقروءة وعرض الإحصاءات فقط. لا يستطيع تعديل الموقع.' };

  const genPw = () => { const al = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%*-_'; const a = new Uint32Array(18); crypto.getRandomValues(a); return Array.from(a, x => al[x % al.length]).join(''); };
  const score = pw => { let s = 0; if (pw.length >= 10) s++; if (pw.length >= 14) s++; if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++; if (/\d/.test(pw)) s++; if (/[^A-Za-z0-9]/.test(pw)) s++; return s; };
  // password input + show/hide + generator + strength meter
  const pwField = (obj, path, label) => {
    const inp = U.inp(obj, path, { type: 'password', dir: 'ltr', autocomplete: 'new-password', minlength: 10 });
    const meter = h('div', { class: 'pw-meter' }, h('i')); const hint = h('small', { class: 'hint' });
    const upd = () => { const sc = score(inp.value); meter.firstChild.style.width = Math.min(100, sc * 20) + '%'; meter.firstChild.style.background = sc < 3 ? 'var(--err)' : sc < 5 ? 'var(--warn)' : 'var(--ok)'; hint.textContent = inp.value.length < 10 ? t('10 أحرف على الأقل') : sc < 3 ? t('ضعيفة: أضف أحرفًا كبيرة وأرقامًا ورموزًا') : t('جيدة'); };
    inp.addEventListener('input', upd); upd();
    return h('div', { class: 'fld' }, h('span', { class: 'lbl', text: label }), inp, meter, hint,
      h('div', { class: 'quick' }, U.btn('👁', () => { inp.type = inp.type === 'password' ? 'text' : 'password'; }, 'sm', { 'aria-label': t('إظهار/إخفاء') }), U.btn('🎲 ' + t('توليد كلمة مرور'), () => { const g = genPw(); inp.value = g; A.set(obj, path, g); inp.type = 'text'; upd(); A.setDirty(true); }, 'sm')));
  };
  const modalForm = ({ title, obj, body, save, ok }) => A.modal({ title, body, onClose: () => A.setDirty(false), actions: [{ label: t('إلغاء'), onClick: c => c() }, { label: ok || t('حفظ'), cls: 'pri', onClick: async c => { try { await save(obj); A.setDirty(false); c(); A.render(); } catch (e) { A.err(e); } } }] });

  // ------------------------------------------------------------------ administrators
  A.route('/users', async () => {
    const r = await json('GET', '/api/admin/users');
    const root = h('div', { class: 'page' }, U.head(t('المديرون'), U.btn('＋ ' + t('إضافة مدير'), addUser, 'pri')));
    root.appendChild(U.card(t('الأدوار'), h('dl', { class: 'kv' }, r.roles.map(k => [h('dt', { text: t(ROLE_L[k]) }), h('dd', { text: t(ROLE_D[k]) })]))));
    root.appendChild(U.card(null, U.table([t('المدير'), t('الدور'), t('الحالة'), t('آخر دخول'), t('الجلسات'), ''], r.items.map(u => [
      h('div', null, h('b', { text: u.name }), h('div', { class: 'muted', dir: 'ltr', text: u.email })), U.chip(t(ROLE_L[u.role] || u.role).split(' (')[0], u.role === 'owner' ? '' : 'mut'), u.disabled ? U.chip(t('معطّل'), 'err') : U.chip(t('نشط'), 'ok'), A.fmtTime(u.lastLogin), String(u.sessions || 0),
      h('div', { class: 'app-act' }, U.btn('✏️', () => editUser(u), 'sm', { 'aria-label': t('تعديل') }), U.btn('🔑', () => resetPw(u), 'sm', { title: t('إعادة تعيين كلمة المرور'), 'aria-label': t('إعادة تعيين كلمة المرور') }),
        U.btn('⏏', async () => { const ok = await A.confirm(t('إنهاء كل جلسات {e}؟', { e: u.email }), { danger: true, ok: t('إنهاء الجلسات') }); if (!ok) return; try { const x = await json('POST', '/api/admin/users/' + encodeURIComponent(u.id) + '/logout'); A.toast(t('أُنهيت {n} جلسة', { n: x.closed })); A.render(); } catch (e) { A.err(e); } }, 'sm', { title: t('إنهاء الجلسات'), 'aria-label': t('إنهاء الجلسات') }))
    ]))));
    function addUser() {
      const o = { email: '', name: '', role: 'editor', password: '' };
      modalForm({ title: t('مدير جديد'), obj: o, ok: t('إنشاء الحساب'), save: x => json('POST', '/api/admin/users', x).then(() => A.toast(t('تم إنشاء الحساب'))),
        body: h('div', { class: 'list-c' }, U.field(t('البريد الإلكتروني'), U.inp(o, 'email', { type: 'email', dir: 'ltr', autocomplete: 'off' })), U.field(t('الاسم'), U.inp(o, 'name', { maxlength: 60 })), U.field(t('الدور'), U.sel(o, 'role', r.roles.map(k => ({ v: k, l: t(ROLE_L[k]) })))), pwField(o, 'password', t('كلمة المرور المؤقتة')), h('p', { class: 'hint', text: t('سلّم كلمة المرور بقناة آمنة، واطلب من المدير تغييرها من «حسابي» بعد أول دخول.') })) });
    }
    function editUser(u) {
      const o = { name: u.name, role: u.role, disabled: u.disabled };
      modalForm({ title: t('تعديل المدير') + ': ' + u.email, obj: o, save: x => json('PUT', '/api/admin/users/' + encodeURIComponent(u.id), x).then(() => A.toast(t('تم الحفظ'))),
        body: h('div', { class: 'list-c' }, U.field(t('الاسم'), U.inp(o, 'name', { maxlength: 60 })), U.field(t('الدور'), U.sel(o, 'role', r.roles.map(k => ({ v: k, l: t(ROLE_L[k]) })))), U.chk(o, 'disabled', t('تعطيل الحساب (يُنهي جلساته فورًا)')), h('p', { class: 'hint', text: t('لا يمكن تعطيل أو تخفيض آخر مالك.') })) });
    }
    function resetPw(u) {
      const o = { password: '' };
      modalForm({ title: t('إعادة تعيين كلمة المرور') + ': ' + u.email, obj: o, ok: t('تعيين'), save: x => json('POST', '/api/admin/users/' + encodeURIComponent(u.id) + '/reset-password', x).then(() => A.toast(t('تم تعيين كلمة المرور وإنهاء جلسات المدير'))),
        body: h('div', { class: 'list-c' }, pwField(o, 'password', t('كلمة المرور الجديدة'))) });
    }
    return root;
  }, 'users:manage');

  // ------------------------------------------------------------------ my account
  A.route('/account', async () => {
    const me = await json('GET', '/api/admin/me'); A.me = Object.assign(A.me || {}, me);
    const u = me.user; const root = h('div', { class: 'page' }, U.head(t('حسابي')));
    root.appendChild(U.card(t('بياناتي'), h('dl', { class: 'kv' }, [[t('الاسم'), u.name], [t('البريد'), u.email], [t('الدور'), t(ROLE_L[u.role] || u.role)], [t('آخر دخول'), A.fmtTime(u.lastLogin)], [t('جلساتي النشطة'), String(me.sessions)]].map(r => [h('dt', { text: r[0] }), h('dd', { dir: r[0] === t('البريد') ? 'ltr' : null, text: r[1] })]))));
    const o = { old: '', new: '', again: '' };
    const form = h('div', { class: 'list-c' }, U.field(t('كلمة المرور الحالية'), U.inp(o, 'old', { type: 'password', dir: 'ltr', autocomplete: 'current-password' })), pwField(o, 'new', t('كلمة المرور الجديدة')), U.field(t('تأكيد كلمة المرور الجديدة'), U.inp(o, 'again', { type: 'password', dir: 'ltr', autocomplete: 'new-password' })));
    root.appendChild(U.card(t('تغيير كلمة المرور'), form, h('p', { class: 'hint', text: t('عند التغيير تُنهى جلساتك الأخرى على بقية الأجهزة.') }),
      U.savebar(async () => {
        if (!o.old || !o.new) throw new Error(t('أدخل كلمة المرور الحالية والجديدة'));
        if (o.new !== o.again) throw new Error(t('تأكيد كلمة المرور لا يطابقها'));
        const r = await json('POST', '/api/admin/account/password', { old: o.old, new: o.new }); o.old = o.new = o.again = ''; A.toast(t('تم تغيير كلمة المرور') + (r.closed ? ' — ' + t('أُنهيت {n} جلسة أخرى', { n: r.closed }) : '')); A.setDirty(false); A.render();
      }, t('تغيير كلمة المرور'))));
    const lang = h('select', { 'aria-label': t('اللغة') }, [['ar', 'العربية'], ['fr', 'Français'], ['en', 'English']].map(l => h('option', { value: l[0], text: l[1] }))); lang.value = A.lang; lang.addEventListener('change', () => A.changeLang && A.changeLang(lang.value));
    root.appendChild(U.card(t('اللغة'), U.field(t('لغة لوحة التحكم'), lang)));
    root.appendChild(U.card(t('الأمان'), h('p', { class: 'muted', text: t('تسجيل الخروج من كل الأجهزة يُنهي كل جلساتك، بما فيها هذه الجلسة.') }),
      h('div', { class: 'quick' }, U.btn('⏏ ' + t('خروج من كل الأجهزة'), async () => { const ok = await A.confirm(t('إنهاء كل جلساتك على كل الأجهزة؟'), { danger: true, ok: t('خروج من الكل') }); if (!ok) return; try { await json('POST', '/api/admin/logout-all'); A.setDirty(false); if (A.onAuthLost) A.onAuthLost(t('تم تسجيل الخروج من كل الأجهزة')); } catch (e) { A.err(e); } }, 'danger'))));
    return root;
  });
})();

/* WHSTO admin — administrators (owner) and my account */
(function () {
  'use strict';
  const A = window.A, h = A.h, t = A.t, U = A.ui;
  const json = (m, p, b) => A.api(m, p, b);
  const ROLE_L = A.ROLE_L = { super_admin: 'مدير عام (Super Admin)', admin: 'مدير (Admin)', editor: 'محرر (Editor)', analyst: 'محلل (Analyst)', viewer: 'مشاهد (Viewer)' };
  const ROLE_D = { super_admin: 'كل الصلاحيات، بما فيها إدارة المديرين الآخرين. يُنصح بحساب واحد أو اثنين فقط، مع التحقق بخطوتين.', admin: 'المحتوى والنشر إلى GitHub Pages والوسائط والرسائل وسجل العمليات والنسخ الاحتياطية، وإدارة المحررين والمحللين والمشاهدين.', editor: 'تعديل التطبيقات والنصوص والأخبار والوسائط، ومعاينة المسودة والنشر، وعرض الإحصاءات.', analyst: 'عرض الإحصاءات وتصديرها (CSV / تقرير PDF)، وقراءة المحتوى دون تعديله.', viewer: 'قراءة المحتوى والإحصاءات فقط، دون أي تعديل أو تصدير.' };
  const roleName = r => t(ROLE_L[r] || r);

  const genPw = () => { const al = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%*-_'; const a = new Uint32Array(18); crypto.getRandomValues(a); return Array.from(a, x => al[x % al.length]).join(''); };
  const score = pw => { let s = 0; if (pw.length >= 10) s++; if (pw.length >= 14) s++; if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++; if (/\d/.test(pw)) s++; if (/[^A-Za-z0-9]/.test(pw)) s++; return s; };
  // password input + show/hide + generator + strength meter
  const pwField = (obj, path, label) => {
    const inp = U.inp(obj, path, { type: 'password', dir: 'ltr', autocomplete: 'new-password', minlength: 10, 'aria-label': label });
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
    const asg = r.assignable || [];
    const root = h('div', { class: 'page' }, U.head(t('المستخدمون والأدوار'), asg.length ? U.btn('＋ ' + t('إضافة مستخدم'), addUser, 'pri') : null));
    root.appendChild(U.card(t('الأدوار والصلاحيات'), h('dl', { class: 'kv roles' }, r.roles.map(k => [h('dt', null, U.chip(roleName(k), k === 'super_admin' ? 'gold' : k === 'admin' ? '' : 'mut')), h('dd', { text: t(ROLE_D[k] || '') })])),
      h('p', { class: 'hint', text: t('مبدأ أقل صلاحية: أعطِ كل شخص أدنى دور يكفي لعمله. لا يستطيع أحد تعديل حسابه أو منح دور مساوٍ لدوره أو أعلى منه؛ والخادم يتحقق من ذلك في كل عملية.') })));
    const twofa = u => (u.twofa ? U.chip('2FA ✓', 'ok') : U.chip(t('بدون 2FA'), 'warn'));
    root.appendChild(U.card(null, U.table([t('المستخدم'), t('الدور'), t('الحالة'), t('آخر دخول'), t('الجلسات'), ''], r.items.map(u => [
      h('div', null, h('b', { text: u.name }), h('div', { class: 'muted', dir: 'ltr', text: u.email })), U.chip(roleName(u.role), u.role === 'super_admin' ? 'gold' : u.role === 'admin' ? '' : 'mut'),
      h('div', { class: 'quick' }, u.disabled ? U.chip(t('معطّل'), 'err') : U.chip(t('نشط'), 'ok'), twofa(u)), A.fmtTime(u.lastLogin), String(u.sessions || 0),
      u.manageable ? h('div', { class: 'app-act' }, U.btn('✏️', () => editUser(u), 'sm', { 'aria-label': t('تعديل') }), U.btn('🔑', () => resetPw(u), 'sm', { title: t('إعادة تعيين كلمة المرور'), 'aria-label': t('إعادة تعيين كلمة المرور') }),
        u.twofa ? U.btn('📵', async () => { const ok = await A.confirm(t('إيقاف التحقق بخطوتين لحساب {e}؟ استخدمه فقط إذا فقد المستخدم هاتفه ورموز الاسترداد، بعد التأكد من هويته.', { e: u.email }), { danger: true, ok: t('إيقاف 2FA') }); if (!ok) return; try { await json('POST', '/api/admin/users/' + encodeURIComponent(u.id) + '/reset-2fa'); A.toast(t('أُوقف التحقق بخطوتين وأُنهيت جلسات المستخدم')); A.render(); } catch (e) { A.err(e); } }, 'sm', { title: t('إعادة تعيين التحقق بخطوتين'), 'aria-label': t('إعادة تعيين التحقق بخطوتين') }) : null,
        U.btn('⏏', async () => { const ok = await A.confirm(t('إنهاء كل جلسات {e}؟', { e: u.email }), { danger: true, ok: t('إنهاء الجلسات') }); if (!ok) return; try { const x = await json('POST', '/api/admin/users/' + encodeURIComponent(u.id) + '/logout'); A.toast(t('أُنهيت {n} جلسة', { n: x.closed })); A.render(); } catch (e) { A.err(e); } }, 'sm', { title: t('إنهاء الجلسات'), 'aria-label': t('إنهاء الجلسات') }))
        : h('small', { class: 'muted', text: u.id === A.me.user.id ? t('حسابك') : t('دور مساوٍ أو أعلى') })
    ]))));
    const roleOpts = () => asg.map(k => ({ v: k, l: roleName(k) }));
    function addUser() {
      const o = { email: '', name: '', role: asg.includes('editor') ? 'editor' : asg[asg.length - 1], password: '' };
      modalForm({ title: t('مستخدم جديد'), obj: o, ok: t('إنشاء الحساب'), save: x => json('POST', '/api/admin/users', x).then(() => A.toast(t('تم إنشاء الحساب'))),
        body: h('div', { class: 'list-c' }, U.field(t('البريد الإلكتروني'), U.inp(o, 'email', { type: 'email', dir: 'ltr', autocomplete: 'off' })), U.field(t('الاسم'), U.inp(o, 'name', { maxlength: 60 })), U.field(t('الدور'), U.sel(o, 'role', roleOpts())), pwField(o, 'password', t('كلمة المرور المؤقتة')), h('p', { class: 'hint', text: t('سلّم كلمة المرور بقناة آمنة، واطلب من المستخدم تغييرها وتفعيل التحقق بخطوتين بعد أول دخول.') })) });
    }
    function editUser(u) {
      const o = { name: u.name, role: u.role, disabled: u.disabled };
      modalForm({ title: t('تعديل المستخدم') + ': ' + u.email, obj: o, save: x => json('PUT', '/api/admin/users/' + encodeURIComponent(u.id), x).then(() => A.toast(t('تم الحفظ'))),
        body: h('div', { class: 'list-c' }, U.field(t('الاسم'), U.inp(o, 'name', { maxlength: 60 })), U.field(t('الدور'), U.sel(o, 'role', roleOpts())), U.chk(o, 'disabled', t('تعطيل الحساب (يُنهي جلساته فورًا)')), h('p', { class: 'hint', text: t('لا يمكن تعطيل أو تخفيض آخر مدير عام.') })) });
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
    root.appendChild(U.card(t('بياناتي'), h('dl', { class: 'kv' }, [[t('الاسم'), u.name], [t('البريد'), u.email], [t('الدور'), roleName(u.role)], [t('التحقق بخطوتين'), u.twofa ? t('مفعّل') : t('غير مفعّل')], [t('آخر دخول'), A.fmtTime(u.lastLogin)], [t('جلساتي النشطة'), String(me.sessions)]].map(r => [h('dt', { text: r[0] }), h('dd', { dir: r[0] === t('البريد') ? 'ltr' : null, text: r[1] })]))));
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
    root.appendChild(U.card(t('الأمان'), h('p', { class: 'muted', text: t('تسجيل الخروج من كل الأجهزة يُنهي كل جلساتك، بما فيها هذه الجلسة.') }), h('p', null, h('a', { class: 'btn sm', href: '#/security' }, '🛡 ' + t('التحقق بخطوتين والأجهزة'))),
      h('div', { class: 'quick' }, U.btn('⏏ ' + t('خروج من كل الأجهزة'), async () => { const ok = await A.confirm(t('إنهاء كل جلساتك على كل الأجهزة؟'), { danger: true, ok: t('خروج من الكل') }); if (!ok) return; try { await json('POST', '/api/admin/logout-all'); A.setDirty(false); if (A.onAuthLost) A.onAuthLost(t('تم تسجيل الخروج من كل الأجهزة')); } catch (e) { A.err(e); } }, 'danger'))));
    return root;
  });
})();

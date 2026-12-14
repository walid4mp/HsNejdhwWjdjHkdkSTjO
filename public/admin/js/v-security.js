/* WHSTO admin — security: my two-step sign-in (TOTP), recovery codes, sessions and devices; the security summary (audit:read). */
(function () {
  'use strict';
  const A = window.A, h = A.h, t = A.t, U = A.ui;
  const json = (m, p, b) => A.api(m, p, b);
  const KIND = { m: 'جوال', t: 'جهاز لوحي', d: 'كمبيوتر' };
  const group = s => String(s || '').replace(/(.{4})/g, '$1 ').trim();
  const saveTxt = (name, text) => { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' })), download: name }); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); };
  const copy = async txt => { try { await navigator.clipboard.writeText(txt); A.toast(t('تم النسخ')); } catch (e) { A.toast(t('تعذّر النسخ — انسخه يدويًا'), 'err'); } };
  const reloadMe = async () => { const me = await json('GET', '/api/admin/me'); A.me = Object.assign(A.me || {}, me); A.csrf = me.csrf || A.csrf; return me; };

  // recovery codes are shown ONCE: the server stores only their hashes
  function showCodes(codes) {
    const txt = 'WHSTO Admin — ' + t('رموز الاسترداد') + '\n' + (A.me && A.me.user ? A.me.user.email : '') + '\n' + new Date().toISOString().slice(0, 10) + '\n\n' + codes.join('\n') + '\n';
    return new Promise(resolve => A.modal({
      title: t('رموز الاسترداد'), onClose: resolve,
      body: h('div', { class: 'list-c' },
        h('p', { class: 'banner warn', text: t('احفظ هذه الرموز الآن في مكان آمن (مدير كلمات مرور أو ورقة مطبوعة). لن تظهر مرة أخرى. كل رمز يُستخدم مرة واحدة إذا فقدت هاتفك.') }),
        h('ol', { class: 'codes', dir: 'ltr' }, codes.map(c => h('li', { class: 'mono', text: c }))),
        h('div', { class: 'quick' }, U.btn('📋 ' + t('نسخ'), () => copy(codes.join('\n')), 'sm'), U.btn('⬇ ' + t('تنزيل ملف نصي'), () => saveTxt('whsto-recovery-codes.txt', txt), 'sm'))),
      actions: [{ label: t('حفظتُ الرموز'), cls: 'pri', onClick: c => c() }]
    }));
  }
  const askPassword = (title, withCode) => new Promise(resolve => {
    const o = { password: '', code: '' }; let done = false; const fin = v => { if (!done) { done = true; resolve(v); } };
    A.modal({ title, onClose: () => fin(null),
      body: h('div', { class: 'list-c' }, U.field(t('كلمة المرور الحالية'), U.inp(o, 'password', { type: 'password', dir: 'ltr', autocomplete: 'current-password' })),
        withCode ? U.field(t('رمز التحقق أو رمز استرداد'), U.inp(o, 'code', { dir: 'ltr', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 11 })) : null),
      actions: [{ label: t('إلغاء'), onClick: c => { fin(null); c(); } }, { label: t('متابعة'), cls: 'pri', onClick: c => { A.setDirty(false); fin(o); c(); } }] });
  });

  A.route('/security', async () => {
    const [me, ss] = await Promise.all([reloadMe(), json('GET', '/api/admin/account/sessions')]);
    const sec = A.can('audit:read') && !me.must2fa ? await json('GET', '/api/admin/security').catch(() => null) : null;
    const on = !!me.user.twofa; const root = h('div', { class: 'page' }, U.head(t('الأمان والأجهزة')));
    if (me.must2fa) root.appendChild(h('div', { class: 'banner warn', role: 'alert' }, h('span', { text: '🔒 ' + t('سياسة الخادم تفرض التحقق بخطوتين على دورك. فعّله الآن للوصول إلى بقية لوحة التحكم.') })));

    // ---- two-step sign-in
    const box = h('div', { class: 'list-c' });
    if (on) {
      box.append(h('p', null, U.chip('✓ ' + t('التحقق بخطوتين مفعّل'), 'ok')),
        h('p', { class: 'muted', text: t('رموز الاسترداد المتبقية: {n}', { n: me.recoveryLeft == null ? '—' : me.recoveryLeft }) }),
        me.recoveryLeft != null && me.recoveryLeft <= 3 ? h('p', { class: 'banner warn', text: t('رموز الاسترداد قاربت على النفاد. أنشئ رموزًا جديدة.') }) : null,
        h('div', { class: 'quick' },
          U.btn('🔁 ' + t('رموز استرداد جديدة'), async () => { const o = await askPassword(t('رموز استرداد جديدة'), false); if (!o) return; try { const r = await json('POST', '/api/admin/account/2fa/recovery', { password: o.password }); await showCodes(r.recovery); A.render(); } catch (e) { A.err(e); } }, 'sm'),
          U.btn('📵 ' + t('إيقاف التحقق بخطوتين'), async () => { const o = await askPassword(t('إيقاف التحقق بخطوتين'), true); if (!o) return; try { await json('POST', '/api/admin/account/2fa/disable', { password: o.password, code: o.code.replace(/\s+/g, '') }); A.toast(t('أُوقف التحقق بخطوتين')); A.render(); } catch (e) { A.err(e); } }, 'sm danger')));
    } else {
      const area = h('div', { class: 'list-c' });
      const start = U.btn('🔐 ' + t('تفعيل التحقق بخطوتين'), async () => {
        start.disabled = true;
        try {
          const r = await json('POST', '/api/admin/account/2fa/setup'); A.clear(area);
          const code = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', dir: 'ltr', maxlength: 6, class: 'otp', placeholder: '123456', 'aria-label': t('رمز التحقق') });
          const confirmBtn = U.btn(t('تأكيد وتفعيل'), async () => {
            confirmBtn.disabled = true;
            try {
              const x = await json('POST', '/api/admin/account/2fa/enable', { code: code.value.replace(/\s+/g, '') });
              await showCodes(x.recovery); const wasForced = A.me.must2fa; await reloadMe(); A.toast(t('فُعّل التحقق بخطوتين. أُنهيت جلساتك على الأجهزة الأخرى.'));
              if (wasForced && A.changeLang) A.changeLang(A.lang); else A.render();
            } catch (e) { A.err(e); confirmBtn.disabled = false; code.focus(); }
          }, 'pri');
          code.addEventListener('keydown', e => { if (e.key === 'Enter') confirmBtn.click(); });
          area.append(
            h('ol', { class: 'steps' },
              h('li', { text: t('ثبّت تطبيق مصادقة على هاتفك (مثل Google Authenticator أو Microsoft Authenticator أو 2FAS أو Aegis).') }),
              h('li', null, t('أضف حسابًا جديدًا بالمفتاح التالي (اختر «إدخال مفتاح الإعداد» ونوع «حسب الوقت»)') + ':',
                h('div', { class: 'secret' }, h('code', { dir: 'ltr', text: group(r.secret) }), U.btn('📋', () => copy(r.secret), 'sm', { 'aria-label': t('نسخ المفتاح') })),
                h('p', { class: 'hint' }, t('على الهاتف نفسه يمكنك فتح الرابط مباشرة') + ': ', h('a', { href: r.uri, dir: 'ltr', text: 'otpauth://…' }))),
              h('li', null, t('اكتب الرمز المكوّن من 6 أرقام الذي يظهر في التطبيق') + ':', h('div', { class: 'quick' }, code, confirmBtn))),
            h('p', { class: 'hint', text: t('المفتاح صالح لمدة 15 دقيقة. لا تشاركه مع أحد، ولا تلتقط له صورة في محادثة.') }));
          code.focus();
        } catch (e) { A.err(e); start.disabled = false; }
      }, 'pri');
      box.append(h('p', null, U.chip(t('التحقق بخطوتين غير مفعّل'), 'warn')),
        h('p', { class: 'muted', text: t('بعد التفعيل يُطلب رمز من تطبيق على هاتفك عند كل تسجيل دخول، فلا تكفي كلمة المرور وحدها لاختراق الحساب.') }), h('div', { class: 'quick' }, start), area);
    }
    root.appendChild(U.card(t('التحقق بخطوتين (2FA)'), box));

    // ---- my sessions
    root.appendChild(U.card(t('الجلسات النشطة'), h('p', { class: 'hint', text: t('كل متصفح سجّلت منه الدخول. أنهِ أي جلسة لا تعرفها، ثم غيّر كلمة المرور.') }),
      U.table([t('الجهاز'), t('آخر نشاط'), t('بدأت'), 'IP', ''], ss.items.map(x => [
        h('div', null, h('b', { text: x.device }), ' ', h('small', { class: 'muted', text: t(KIND[x.kind] || KIND.d) }), x.current ? h('div', null, U.chip(t('هذه الجلسة'), 'ok')) : null),
        A.fmtTime(x.last), A.fmtTime(x.created), h('span', { class: 'mono', dir: 'ltr', text: x.ip || '' }),
        x.current ? '' : U.btn('⏏ ' + t('إنهاء'), async () => { try { await json('DELETE', '/api/admin/account/sessions/' + encodeURIComponent(x.id)); A.toast(t('أُنهيت الجلسة')); A.render(); } catch (e) { A.err(e); } }, 'sm danger')
      ])),
      h('div', { class: 'quick' }, U.btn('⏏ ' + t('خروج من كل الأجهزة'), async () => { const ok = await A.confirm(t('إنهاء كل جلساتك على كل الأجهزة؟'), { danger: true, ok: t('خروج من الكل') }); if (!ok) return; try { await json('POST', '/api/admin/logout-all'); A.setDirty(false); if (A.onAuthLost) A.onAuthLost(t('تم تسجيل الخروج من كل الأجهزة')); } catch (e) { A.err(e); } }, 'sm danger'))));
    // ---- known devices
    root.appendChild(U.card(t('الأجهزة المعروفة'), h('p', { class: 'hint', text: t('يُسجَّل تنبيه في سجل العمليات عند الدخول من جهاز جديد.') }),
      U.table([t('الجهاز'), t('أول دخول'), t('آخر دخول')], (ss.devices || []).map(d => [d.label, A.fmtTime(d.first), A.fmtTime(d.last)]))));

    // ---- security summary (who may read the audit log)
    if (sec) {
      root.appendChild(h('div', { class: 'kpis' }, U.kpi(sec.failed24h, t('محاولات دخول فاشلة (24 ساعة)')), U.kpi(sec.locked24h, t('عمليات قفل (24 ساعة)')), U.kpi(sec.newDevices24h, t('دخول من أجهزة جديدة (24 ساعة)')), U.kpi(sec.denied24h, t('محاولات بلا صلاحية (24 ساعة)'))));
      root.appendChild(U.card(t('حسابات بدون تحقق بخطوتين'), sec.without2fa.length ? U.table([t('البريد'), t('الدور')], sec.without2fa.map(u => [h('span', { dir: 'ltr', text: u.email }), t((A.ROLE_L || {})[u.role] || u.role)])) : U.empty(t('كل الحسابات النشطة تستخدم التحقق بخطوتين')),
        h('p', { class: 'hint', text: sec.require2fa.length ? t('الأدوار التي يفرض عليها الخادم التحقق بخطوتين: {r}', { r: sec.require2fa.map(r => t((A.ROLE_L || {})[r] || r)).join(A.lang === 'ar' ? '\u060C ' : ', ') }) : t('لفرض التحقق بخطوتين على أدوار معيّنة اضبط المتغير REQUIRE_2FA على الخادم (مثال: super_admin,admin).') })));
      root.appendChild(U.card(t('أحداث أمنية حديثة'), U.table([t('الوقت'), t('المستخدم'), t('الإجراء'), 'IP'], sec.items.map(e => [A.fmtTime(e.ts), h('span', { dir: 'ltr', text: e.email || '—' }), A.actLabel(e.action), h('span', { class: 'mono', dir: 'ltr', text: e.ip || '' })])),
        h('div', { class: 'quick' }, h('a', { class: 'btn sm', href: '#/audit' }, '🧾 ' + t('سجل العمليات الكامل')))));
    }
    return root;
  });
})();

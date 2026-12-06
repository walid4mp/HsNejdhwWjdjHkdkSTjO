/* WHSTO admin — dashboard + statistics */
(function () {
  'use strict';
  const A = window.A, h = A.h, t = A.t, U = A.ui;

  A.ACT = {
      'login': 'تسجيل دخول', 'login.failed': 'محاولة دخول فاشلة', 'login.locked': 'قفل بسبب محاولات كثيرة', 'logout': 'تسجيل خروج', 'logout-all': 'إنهاء كل الجلسات',
      'account.password': 'تغيير كلمة المرور', 'app.create': 'إضافة تطبيق', 'app.update': 'تعديل تطبيق', 'app.delete': 'حذف تطبيق', 'app.reorder': 'ترتيب التطبيقات',
      'button.create': 'إضافة زر', 'button.update': 'تعديل زر', 'button.delete': 'حذف زر', 'button.reorder': 'ترتيب الأزرار',
      'news.create': 'إضافة خبر', 'news.update': 'تعديل خبر', 'news.delete': 'حذف خبر', 'news.reorder': 'ترتيب الأخبار',
      'banner.create': 'إضافة شريط', 'banner.update': 'تعديل شريط', 'banner.delete': 'حذف شريط', 'banner.reorder': 'ترتيب الأشرطة',
      'site.update': 'تعديل إعدادات الموقع', 'meta.update': 'تعديل SEO الصفحات', 'slots.update': 'تعديل نصوص', 'doc.update': 'تعديل صفحة قانونية', 'doc.delete': 'حذف صفحة قانونية',
      'publish': 'نشر التغييرات', 'discard': 'إلغاء المسودة', 'restore': 'استعادة نسخة', 'upload': 'رفع ملف', 'upload.delete': 'حذف ملف مرفوع',
      'message.read': 'تحديث حالة رسالة', 'message.delete': 'حذف رسالة', 'user.create': 'إضافة مدير', 'user.update': 'تعديل مدير', 'user.reset-password': 'إعادة تعيين كلمة مرور مدير', 'user.logout': 'إنهاء جلسات مدير',
      'denied': 'محاولة بلا صلاحية', 'backup.export': 'تصدير نسخة احتياطية', 'admin.env-reset': 'إعادة تعيين كلمة مرور المالك من البيئة'
  };
  A.actLabel = a => (A.ACT[a] ? t(A.ACT[a]) : a);
  const recentTable = items => U.table([t('الوقت'), t('المستخدم'), t('الإجراء'), t('الهدف')], items.map(e => [A.fmtTime(e.ts), e.email || '—', A.actLabel(e.action), h('span', { dir: 'ltr', class: 'mono', text: e.target || '' })]));

  function dayBars(days, n) {
    const out = []; const today = new Date();
    for (let i = n - 1; i >= 0; i--) { const d = new Date(today.getTime() - i * 864e5).toISOString().slice(0, 10); out.push([d, (days && days[d]) || 0]); }
    const mx = Math.max(1, ...out.map(x => x[1]));
    return h('div', { class: 'bars', role: 'img', 'aria-label': t('الزيارات اليومية') }, out.map(([d, v]) => { const col = h('div', { class: 'bar', title: d + ': ' + v }, h('i'), h('small', { text: d.slice(5) })); col.firstChild.style.height = Math.max(3, Math.round(v / mx * 100)) + '%'; return col; }));
  }

  A.route('/', async () => {
    const d = await A.api('GET', '/api/admin/dashboard');
    const root = h('div', { class: 'page' }, U.head(t('لوحة المعلومات')));
    if (d.dirty) {
      root.appendChild(h('div', { class: 'banner warn' }, h('span', { text: '✏️ ' + t('لديك تغييرات غير منشورة على الموقع (مسودة).') }),
        h('div', { class: 'banner-a' }, U.btn(t('معاينة'), () => U.open('/preview/'), 'sm'), A.can('content:publish') ? U.btn(t('مراجعة ونشر'), () => A.go('#/publish'), 'sm pri') : null)));
    }
    const k = h('div', { class: 'kpis' });
    if (d.stats) k.append(U.kpi(d.stats.visitors, t('زوار (7 أيام)')), U.kpi(d.stats.pageviews, t('مشاهدات الصفحات (7 أيام)')), U.kpi(d.stats.downloads, t('تنزيلات التطبيقات (7 أيام)'), t('الإجمالي') + ': ' + A.fmtNum(d.stats.totalDownloads)), U.kpi(d.stats.clicks, t('نقرات الأزرار (7 أيام)')));
    if (d.apps) k.append(U.kpi(d.apps.shown, t('تطبيقات ظاهرة'), t('من أصل') + ' ' + d.apps.total));
    if (d.messages) k.append(U.kpi(d.messages.unread, t('رسائل غير مقروءة'), t('الإجمالي') + ': ' + d.messages.total));
    if (d.admins) k.append(U.kpi(d.admins.active, t('مديرون نشطون'), t('الإجمالي') + ': ' + d.admins.total));
    root.appendChild(k);
    if (d.stats) root.appendChild(U.card(t('الزيارات اليومية (آخر 14 يومًا)'), dayBars(d.stats.days, 14), h('p', { class: 'hint', text: t('إحصاءات حقيقية من زيارات الموقع؛ لا تُخزَّن عناوين IP.') })));
    const quick = h('div', { class: 'quick' });
    if (A.can('content:write')) quick.append(h('a', { class: 'btn', href: '#/apps/new' }, '＋ ' + t('إضافة تطبيق')), h('a', { class: 'btn', href: '#/contact' }, '✉️ ' + t('تعديل البريد والواتساب')), h('a', { class: 'btn', href: '#/content/texts/home' }, '🧩 ' + t('تعديل نصوص الرئيسية')));
    if (A.can('stats:read')) quick.append(h('a', { class: 'btn', href: '#/stats' }, '📈 ' + t('الإحصاءات التفصيلية')));
    root.appendChild(U.card(t('اختصارات'), quick));
    root.appendChild(U.card(t('آخر التغييرات'), recentTable(d.recent || [])));
    return root;
  });

  // ------------------------------------------------------------------ statistics
  A.route('/stats', async ({ query }) => {
    const days = query.days != null ? Number(query.days) : 7;
    const s = await A.api('GET', '/api/admin/stats?days=' + days);
    let RN = null; try { RN = new Intl.DisplayNames([A.lang === 'ar' ? 'ar' : A.lang], { type: 'region' }); } catch (e) { /* unsupported */ }
    const cn = c => { if (!c || c === '؟') return t('غير معروف'); try { return RN ? RN.of(c) : c; } catch (e) { return c; } };
    // labels produced by the tracker are Arabic keys (devices, direct traffic, page flow «من X إلى Y»)
    const lab = k => { const m = /^من (.+) إلى (.+)$/.exec(k); return m ? t('من {a} إلى {b}', { a: m[1], b: m[2] }) : t(k); };
    const top = (o, n) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, n || 10);
    const tb = (head, o, n, map) => U.table(head, top(o, n).map(r => (map ? map(r) : r)));
    const sel = h('select', { 'aria-label': t('الفترة'), on: { change: e => A.go('#/stats?days=' + e.target.value) } }, [[1, t('آخر 24 ساعة')], [7, t('آخر 7 أيام')], [30, t('آخر 30 يومًا')], [0, t('كل الوقت')]].map(o => h('option', { value: o[0], text: o[1] })));
    sel.value = String(days);
    const root = h('div', { class: 'page' }, U.head(t('الإحصاءات'), sel));
    root.appendChild(h('div', { class: 'kpis' }, U.kpi(s.visitors, t('زوار مختلفون')), U.kpi(s.sessions, t('جلسات')), U.kpi(s.pv, t('مشاهدات الصفحات')), U.kpi(s.dlTotal, t('تنزيلات التطبيقات')), U.kpi(s.vidViewers, t('مشاهدو الفيديو')), U.kpi(s.clkTotal, t('نقرات الأزرار'))));
    root.appendChild(U.card(t('الزيارات اليومية'), dayBars(s.days, days === 0 ? 30 : Math.min(60, Math.max(7, days)))));
    root.appendChild(U.card('⬇️ ' + t('تنزيلات كل تطبيق'), U.table([t('التطبيق'), t('تنزيلات'), t('أشخاص مختلفون')], Object.entries(s.dl || {}).map(([k, v]) => [k, A.fmtNum(v.n), A.fmtNum(v.u)]))));
    const vids = Object.entries(s.videos || {});
    root.appendChild(U.card('🎬 ' + t('الفيديوهات'), vids.length ? vids.map(([k, v]) => h('div', { class: 'sub-card' }, h('b', { dir: 'ltr', text: k }), h('p', { class: 'muted', text: t('مشاهدون') + ': ' + v.viewers + ' · ' + t('إجمالي المشاهدة') + ': ' + A.fmtDur(v.total) + ' · ' + t('المتوسط') + ': ' + A.fmtDur(v.avg) + (v.dur ? ' · ' + t('مدة الفيديو') + ': ' + A.fmtDur(v.dur) : '') }),
      U.table([t('الزائر'), t('الدولة / المدينة'), t('مدة المشاهدة'), t('النسبة')], v.per.map(p => ['#' + p.v.slice(0, 6), cn(p.cc) + (p.ct ? ' / ' + p.ct : ''), A.fmtDur(p.sec), v.dur ? Math.min(100, Math.round(p.sec / v.dur * 100)) + '%' : '-'])))) : U.empty(t('لا توجد مشاهدات بعد'))));
    const g = h('div', { class: 'grid2' },
      U.card('📄 ' + t('أكثر الصفحات زيارة'), tb([t('الصفحة'), t('مشاهدات')], s.pages, 10)),
      U.card('🚪 ' + t('صفحات الدخول'), tb([t('الصفحة'), t('جلسات')], s.entry, 10)),
      U.card('🌍 ' + t('الدول'), tb([t('الدولة'), t('زوار')], s.countries, 10, r => [cn(r[0]), r[1]])),
      U.card('🏙 ' + t('المدن'), tb([t('المدينة'), t('زوار')], s.cities, 10)),
      U.card('🔗 ' + t('مصادر الزيارات'), tb([t('المصدر'), t('جلسات')], s.refs, 10, r => [lab(r[0]), r[1]])),
      U.card('📱 ' + t('الأجهزة'), tb([t('الجهاز'), t('زوار')], s.devices, 5, r => [lab(r[0]), r[1]])),
      U.card('👆 ' + t('النقرات (واتساب، تنزيل، روابط)'), tb([t('الزر / الرابط'), t('نقرات')], s.clicks, 20)),
      U.card('➡️ ' + t('الانتقال بين الصفحات'), tb([t('الانتقال'), t('مرات')], s.flow, 10, r => [lab(r[0]), r[1]])));
    root.appendChild(g);
    return root;
  }, 'stats:read');
})();

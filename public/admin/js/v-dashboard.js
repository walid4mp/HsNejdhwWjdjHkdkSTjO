/* WHSTO admin — dashboard + analytics (cookieless, privacy-respecting: no IP addresses or cookies are stored) */
(function () {
  'use strict';
  const A = window.A, h = A.h, t = A.t, U = A.ui;

  A.ACT = {
      'login': 'تسجيل دخول', 'login.failed': 'محاولة دخول فاشلة', 'login.locked': 'قفل بسبب محاولات كثيرة', 'logout': 'تسجيل خروج', 'logout-all': 'إنهاء كل الجلسات',
      'login.password-ok': 'كلمة مرور صحيحة (بانتظار رمز التحقق)', 'login.2fa-failed': 'رمز تحقق خاطئ', 'login.new-device': 'دخول من جهاز جديد', 'login.recovery-code': 'دخول برمز استرداد',
      'account.password': 'تغيير كلمة المرور', 'account.2fa-enable': 'تفعيل التحقق بخطوتين', 'account.2fa-disable': 'إيقاف التحقق بخطوتين', 'account.2fa-recovery-renew': 'رموز استرداد جديدة', 'account.session-revoke': 'إنهاء جلسة',
      'app.create': 'إضافة تطبيق', 'app.update': 'تعديل تطبيق', 'app.delete': 'حذف تطبيق', 'app.reorder': 'ترتيب التطبيقات',
      'button.create': 'إضافة زر', 'button.update': 'تعديل زر', 'button.delete': 'حذف زر', 'button.reorder': 'ترتيب الأزرار',
      'news.create': 'إضافة خبر', 'news.update': 'تعديل خبر', 'news.delete': 'حذف خبر', 'news.reorder': 'ترتيب الأخبار',
      'banner.create': 'إضافة شريط', 'banner.update': 'تعديل شريط', 'banner.delete': 'حذف شريط', 'banner.reorder': 'ترتيب الأشرطة',
      'site.update': 'تعديل إعدادات الموقع', 'meta.update': 'تعديل SEO الصفحات', 'slots.update': 'تعديل نصوص', 'doc.update': 'تعديل صفحة قانونية', 'doc.delete': 'حذف صفحة قانونية',
      'publish': 'نشر التغييرات', 'discard': 'إلغاء المسودة', 'restore': 'استعادة نسخة', 'upload': 'رفع ملف', 'upload.delete': 'حذف ملف مرفوع', 'upload.r2-failed': 'فشل الرفع إلى R2',
      'deploy': 'نشر إلى GitHub Pages', 'deploy.failed': 'فشل النشر إلى GitHub Pages', 'storage.test': 'اختبار تخزين R2', 'stats.export': 'تصدير الإحصاءات',
      'message.read': 'تحديث حالة رسالة', 'message.delete': 'حذف رسالة', 'user.create': 'إضافة مستخدم', 'user.update': 'تعديل مستخدم', 'user.reset-password': 'إعادة تعيين كلمة مرور مستخدم', 'user.reset-2fa': 'إعادة تعيين التحقق بخطوتين لمستخدم', 'user.logout': 'إنهاء جلسات مستخدم',
      'denied': 'محاولة بلا صلاحية', 'backup.export': 'تصدير نسخة احتياطية', 'admin.env-reset': 'إعادة تعيين كلمة مرور المدير العام من البيئة'
  };
  A.actLabel = a => (A.ACT[a] ? t(A.ACT[a]) : a);
  const recentTable = items => U.table([t('الوقت'), t('المستخدم'), t('الإجراء'), t('الهدف')], items.map(e => [A.fmtTime(e.ts), e.email || '—', A.actLabel(e.action), h('span', { dir: 'ltr', class: 'mono', text: e.target || '' })]));

  // change against the previous period of the same length, as a coloured chip
  const delta = (cur, prev) => {
    if (prev == null) return null;
    if (!prev) return cur ? U.chip(t('جديد'), 'ok') : null;
    const p = Math.round((cur - prev) / prev * 100);
    return U.chip((p > 0 ? '▲ +' : p < 0 ? '▼ ' : '') + p + '%', p > 0 ? 'ok' : p < 0 ? 'err' : 'mut');
  };
  const kpi = (n, label, prev, note) => { const k = U.kpi(n, label, note); const d = delta(n, prev); if (d) k.appendChild(h('div', { class: 'kpi-d', title: t('الفترة السابقة') + ': ' + A.fmtNum(prev) }, d)); return k; };

  // daily bars; long ranges are summed per week so every bar stays readable
  function dayBars(days, fallbackN) {
    let rows = Object.keys(days || {}).sort().map(d => [d, days[d]]);
    if (!rows.length || (fallbackN && rows.length < 2)) { rows = []; const today = Date.now(); for (let i = (fallbackN || 14) - 1; i >= 0; i--) { const d = new Date(today - i * 864e5).toISOString().slice(0, 10); rows.push([d, (days && days[d]) || 0]); } }
    if (rows.length > 62) { const w = []; for (let i = 0; i < rows.length; i += 7) { const c = rows.slice(i, i + 7); w.push([c[0][0], c.reduce((s, x) => s + x[1], 0)]); } rows = w; }
    const mx = Math.max(1, ...rows.map(x => x[1]));
    return h('div', { class: 'bars', role: 'img', 'aria-label': t('الزيارات اليومية') + ': ' + rows.map(r => r[0] + ' ' + r[1]).join(A.lang === 'ar' ? '\u060C ' : ', ') }, rows.map(([d, v]) => { const col = h('div', { class: 'bar', title: d + ': ' + v }, h('i'), h('small', { text: d.slice(5) })); col.firstChild.style.height = Math.max(3, Math.round(v / mx * 100)) + '%'; return col; }));
  }
  const ALERT = { 'traffic-drop': 'انخفاض الزيارات بنسبة {n}% مقارنة بالفترة السابقة', 'traffic-spike': 'ارتفاع الزيارات بنسبة {n}% مقارنة بالفترة السابقة', 'vital-poor': 'أداء ضعيف: {k} عند {n} (المئين 75)', 'no-data': 'لا توجد زيارات مسجّلة في هذه الفترة' };
  const alertList = list => (list && list.length ? h('div', { class: 'alerts' }, list.map(a => h('div', { class: 'banner ' + (a.level === 'warn' ? 'warn' : 'info') }, (a.level === 'warn' ? '⚠️ ' : 'ℹ️ ') + t(ALERT[a.code] || a.code, { n: a.n > 0 && a.code === 'traffic-spike' ? '+' + a.n : a.n, k: String(a.k || '').toUpperCase() })))) : null);
  const VIT = { lcp: ['LCP', 'أكبر عنصر مرئي', v => (v / 1000).toFixed(2) + ' s'], inp: ['INP', 'الاستجابة للتفاعل', v => Math.round(v) + ' ms'], cls: ['CLS', 'ثبات التخطيط', v => Number(v).toFixed(3)], ttfb: ['TTFB', 'زمن أول بايت', v => Math.round(v) + ' ms'] };
  const RATE = { good: ['جيد', 'ok'], ni: ['يحتاج تحسينًا', 'warn'], poor: ['ضعيف', 'err'] };
  const vitals = v => h('div', { class: 'vitals' }, Object.keys(VIT).map(k => { const x = (v || {})[k] || {}; return h('div', { class: 'vital' }, h('b', { dir: 'ltr', text: VIT[k][0] }), h('span', { class: 'v', dir: 'ltr', text: x.p75 == null ? '—' : VIT[k][2](x.p75) }), h('small', { class: 'muted', text: t(VIT[k][1]) + ' · ' + t('عينات') + ': ' + A.fmtNum(x.n || 0) }), x.rating ? U.chip(t(RATE[x.rating][0]), RATE[x.rating][1]) : null); }));

  A.route('/', async () => {
    const d = await A.api('GET', '/api/admin/dashboard');
    const root = h('div', { class: 'page' }, U.head(t('لوحة المعلومات')));
    if (!d.me2fa) root.appendChild(h('div', { class: 'banner info' }, h('span', { text: '🔐 ' + t('التحقق بخطوتين غير مفعّل على حسابك. فعّله لحماية لوحة التحكم.') }), h('div', { class: 'banner-a' }, h('a', { class: 'btn sm pri', href: '#/security' }, t('تفعيل الآن')))));
    if (d.dirty) {
      root.appendChild(h('div', { class: 'banner warn' }, h('span', { text: '✏️ ' + t('لديك تغييرات غير منشورة على الموقع (مسودة).') }),
        h('div', { class: 'banner-a' }, U.btn(t('معاينة'), () => U.open('/preview/'), 'sm'), A.can('content:publish') ? U.btn(t('مراجعة ونشر'), () => A.go('#/publish'), 'sm pri') : null)));
    }
    const k = h('div', { class: 'kpis' }); const p = (d.stats && d.stats.previous) || {};
    if (d.stats) k.append(kpi(d.stats.realtime, t('زوار الآن (آخر 5 دقائق)')), kpi(d.stats.visitors, t('زوار (7 أيام)'), p.visitors), kpi(d.stats.pageviews, t('مشاهدات الصفحات (7 أيام)'), p.pv), kpi(d.stats.downloads, t('تنزيلات التطبيقات (7 أيام)'), p.dlTotal, t('الإجمالي') + ': ' + A.fmtNum(d.stats.totalDownloads)), kpi(d.stats.clicks, t('نقرات الأزرار (7 أيام)'), p.clkTotal));
    if (d.apps) k.append(U.kpi(d.apps.shown, t('تطبيقات ظاهرة'), t('من أصل') + ' ' + d.apps.total));
    if (d.messages) k.append(U.kpi(d.messages.unread, t('رسائل غير مقروءة'), t('الإجمالي') + ': ' + d.messages.total));
    if (d.admins) k.append(U.kpi(d.admins.active, t('مستخدمو اللوحة النشطون'), t('الإجمالي') + ': ' + d.admins.total));
    root.appendChild(k);
    if (d.stats) {
      const al = alertList((d.stats.alerts || []).filter(a => a.code !== 'no-data')); if (al) root.appendChild(al);
      root.appendChild(U.card(t('الزيارات اليومية (آخر 7 أيام)'), dayBars(d.stats.days, 7), h('p', { class: 'hint', text: t('إحصاءات حقيقية من زيارات الموقع، بدون ملفات تعريف ارتباط؛ لا تُخزَّن عناوين IP.') })));
      root.appendChild(U.card(t('أداء الموقع عند الزوار (Core Web Vitals)'), vitals(d.stats.vitals)));
    }
    const g = h('div', { class: 'grid2' });
    if (d.deploy) {
      const l = d.deploy.last;
      g.appendChild(U.card('🚀 ' + t('النشر إلى GitHub Pages'), !d.deploy.enabled ? h('p', { class: 'muted', text: t('غير مُعدّ على هذا الخادم. يُنشر الموقع من المستودع كما هو الآن.') })
        : h('dl', { class: 'kv' }, [[t('آخر نشر'), l ? A.fmtTime(l.at) : '—'], [t('النتيجة'), l ? (l.ok ? (l.changed ? t('تم: {n} ملف', { n: l.uploaded }) : t('لا تغييرات')) : t('فشل') + ': ' + (l.error || '')) : '—'], [t('الإيداع'), l && l.commit ? l.commit.slice(0, 10) : '—']].map(r => [h('dt', { text: r[0] }), h('dd', { dir: 'auto', text: r[1] })])),
        h('div', { class: 'quick' }, h('a', { class: 'btn sm', href: '#/publish' }, t('النشر والنسخ')))));
    }
    if (d.security) g.appendChild(U.card('🛡 ' + t('الأمان (24 ساعة)'), h('dl', { class: 'kv' }, [[t('محاولات دخول فاشلة'), d.security.failed24h], [t('عمليات قفل'), d.security.locked24h], [t('دخول من أجهزة جديدة'), d.security.newDevices24h], [t('حسابات بدون تحقق بخطوتين'), d.security.without2fa]].map(r => [h('dt', { text: r[0] }), h('dd', { text: A.fmtNum(r[1]) })])),
      h('div', { class: 'quick' }, h('a', { class: 'btn sm', href: '#/security' }, t('الأمان والأجهزة')))));
    if (g.children.length) root.appendChild(g);
    const quick = h('div', { class: 'quick' });
    if (A.can('content:write')) quick.append(h('a', { class: 'btn', href: '#/apps/new' }, '＋ ' + t('إضافة تطبيق')), h('a', { class: 'btn', href: '#/news' }, '📰 ' + t('الأخبار والإعلانات')), h('a', { class: 'btn', href: '#/contact' }, '✉️ ' + t('تعديل البريد والواتساب')), h('a', { class: 'btn', href: '#/content/texts/home' }, '🧩 ' + t('تعديل نصوص الرئيسية')));
    if (A.can('stats:read')) quick.append(h('a', { class: 'btn', href: '#/stats' }, '📈 ' + t('الإحصاءات التفصيلية')));
    if (quick.children.length) root.appendChild(U.card(t('اختصارات'), quick));
    root.appendChild(U.card(t('آخر التغييرات'), recentTable(d.recent || [])));
    return root;
  });

  // ------------------------------------------------------------------ analytics
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  A.route('/stats', async ({ query }) => {
    const custom = ISO.test(query.from || '');
    const days = custom ? null : (query.days != null ? Math.max(0, Number(query.days) || 0) : 7);
    const compare = query.compare !== '0';
    const qs = new URLSearchParams(); if (custom) { qs.set('from', query.from); if (ISO.test(query.to || '')) qs.set('to', query.to); } else qs.set('days', String(days)); if (compare) qs.set('compare', '1');
    const s = await A.api('GET', '/api/admin/stats?' + qs.toString());
    let RN = null; try { RN = new Intl.DisplayNames([A.lang], { type: 'region' }); } catch (e) { /* unsupported */ }
    let LN = null; try { LN = new Intl.DisplayNames([A.lang], { type: 'language' }); } catch (e) { /* unsupported */ }
    const cn = c => { if (!c || c === '??' || c === '؟') return t('غير معروف'); try { return RN ? RN.of(c) : c; } catch (e) { return c; } };
    const LAB = { direct: 'مباشر (بدون مصدر)', mobile: 'جوال', tablet: 'جهاز لوحي', desktop: 'كمبيوتر' };
    const lab = k => (LAB[k] ? t(LAB[k]) : k);
    const top = (o, n) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, n || 10);
    const tb = (head, o, n, map) => U.table(head, top(o, n).map(r => (map ? map(r) : [h('span', { dir: 'auto', text: r[0] }), A.fmtNum(r[1])])));

    // ---- range controls
    const sel = h('select', { 'aria-label': t('الفترة') }, [[1, t('آخر 24 ساعة')], [7, t('آخر 7 أيام')], [30, t('آخر 30 يومًا')], [90, t('آخر 90 يومًا')], [365, t('آخر سنة')], [0, t('كل الوقت')], ['c', t('فترة مخصّصة…')]].map(o => h('option', { value: o[0], text: o[1] })));
    sel.value = custom ? 'c' : String(days);
    const today = new Date().toISOString().slice(0, 10);
    const from = h('input', { type: 'date', max: today, 'aria-label': t('من'), value: custom ? query.from : new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10) });
    const to = h('input', { type: 'date', max: today, 'aria-label': t('إلى'), value: custom && ISO.test(query.to || '') ? query.to : today });
    const cmp = h('input', { type: 'checkbox' }); cmp.checked = compare;
    const dates = h('div', { class: 'quick' + (custom ? '' : ' hidden') }, U.field(t('من'), from), U.field(t('إلى'), to), U.btn(t('تطبيق'), () => go(), 'sm pri'));
    const go = () => {
      const p = new URLSearchParams();
      if (sel.value === 'c') { if (!ISO.test(from.value)) return A.toast(t('اختر تاريخ البداية'), 'err'); p.set('from', from.value); if (ISO.test(to.value)) p.set('to', to.value); } else p.set('days', sel.value);
      if (!cmp.checked) p.set('compare', '0'); A.go('#/stats?' + p.toString());
    };
    sel.addEventListener('change', () => { if (sel.value === 'c') dates.classList.remove('hidden'); else go(); });
    cmp.addEventListener('change', go);
    const exp = A.can('stats:export');
    const csvQs = new URLSearchParams(qs); csvQs.delete('compare');
    const root = h('div', { class: 'page stats-page' }, U.head(t('الإحصاءات'), sel,
      exp ? h('a', { class: 'btn', href: '/api/admin/stats/export.csv?' + csvQs.toString(), download: '' }, '⬇ CSV') : null,
      exp ? U.btn('🖨 ' + t('تقرير PDF'), () => window.print(), '') : null));
    root.appendChild(h('div', { class: 'card filters' }, dates, h('label', { class: 'switch' }, cmp, h('span', { class: 'sw' }), h('span', { text: t('مقارنة بالفترة السابقة') })),
      h('p', { class: 'hint', text: t('الفترة') + ': ' + (s.range.from ? A.fmtTime(s.range.from) : t('منذ البداية')) + ' → ' + A.fmtTime(s.range.to) + (exp ? ' · ' + t('لحفظ تقرير PDF اختر «حفظ بصيغة PDF» في نافذة الطباعة.') : '') })));
    root.appendChild(h('div', { class: 'print-h' }, h('b', { text: 'WHSTO — ' + t('تقرير الإحصاءات') }), h('span', { text: (s.range.from ? A.fmtTime(s.range.from) : t('منذ البداية')) + ' → ' + A.fmtTime(s.range.to) })));

    const p = s.previous || {};
    root.appendChild(h('div', { class: 'kpis' }, kpi(s.realtime, t('زوار الآن (آخر 5 دقائق)')), kpi(s.visitors, t('زوار مختلفون'), p.visitors), kpi(s.sessions, t('جلسات'), p.sessions), kpi(s.pv, t('مشاهدات الصفحات'), p.pv),
      kpi(s.dlTotal, t('تنزيلات التطبيقات'), p.dlTotal), kpi(s.clkTotal, t('نقرات الأزرار'), p.clkTotal), kpi(s.searchTotal, t('عمليات البحث'), p.searchTotal), kpi(s.vidViewers, t('مشاهدو الفيديو'))));
    const al = alertList(s.alerts); if (al) root.appendChild(al);
    root.appendChild(U.card(t('الزيارات اليومية'), dayBars(s.days, days === 0 ? 30 : 0)));
    root.appendChild(U.card(t('أداء الموقع عند الزوار (Core Web Vitals)'), vitals(s.vitals), h('p', { class: 'hint', text: t('قيم المئين 75 من متصفحات الزوار الحقيقيين. الحدود: LCP ≤ 2.5s، INP ≤ 200ms، CLS ≤ 0.1، TTFB ≤ 800ms.') })));

    const g = h('div', { class: 'grid2' },
      U.card('📄 ' + t('أكثر الصفحات زيارة'), tb([t('الصفحة'), t('مشاهدات')], s.pages, 12)),
      U.card('🚪 ' + t('صفحات الدخول'), tb([t('الصفحة'), t('جلسات')], s.entry, 10)),
      U.card('🔗 ' + t('مصادر الزيارات'), tb([t('المصدر'), t('جلسات')], s.refs, 10, r => [h('span', { dir: 'auto', text: lab(r[0]) }), A.fmtNum(r[1])])),
      U.card('🏷 ' + t('حملات (utm_source)'), tb([t('الحملة'), t('جلسات')], s.sources, 10)),
      U.card('🌍 ' + t('الدول'), tb([t('الدولة'), t('زوار')], s.countries, 12, r => [cn(r[0]), A.fmtNum(r[1])])),
      U.card('🗣 ' + t('لغة الصفحة'), tb([t('اللغة'), t('زوار')], s.langs, 3, r => [(LN ? (() => { try { return LN.of(r[0]); } catch (e) { return r[0]; } })() : r[0]), A.fmtNum(r[1])])),
      U.card('📱 ' + t('الأجهزة'), tb([t('الجهاز'), t('زوار')], s.devices, 3, r => [lab(r[0]), A.fmtNum(r[1])])),
      U.card('🧭 ' + t('المتصفحات'), tb([t('المتصفح'), t('زوار')], s.browsers, 8)),
      U.card('💻 ' + t('أنظمة التشغيل'), tb([t('النظام'), t('زوار')], s.os, 8)),
      U.card('👆 ' + t('النقرات (متاجر، روابط، بريد)'), tb([t('الزر / الرابط'), t('نقرات')], s.clicks, 15)),
      U.card('🛒 ' + t('نقرات المتاجر لكل تطبيق'), tb([t('التطبيق / المتجر'), t('نقرات')], s.stores, 10)),
      U.card('🪐 ' + t('عوالم التطبيقات المفتوحة'), tb([t('التطبيق'), t('مرات')], s.worlds, 10)),
      U.card('🔎 ' + t('عمليات البحث في الأسئلة الشائعة'), tb([t('عبارة البحث'), t('مرات')], s.searches, 10)),
      U.card('⚡ ' + t('أحداث مخصّصة'), tb([t('الحدث'), t('مرات')], s.events, 10)),
      U.card('➡️ ' + t('الانتقال بين الصفحات'), tb([t('الانتقال'), t('مرات')], s.flow, 10, r => [h('span', { dir: 'ltr', text: r[0] }), A.fmtNum(r[1])])),
      U.card('⬇️ ' + t('تنزيلات كل تطبيق'), U.table([t('التطبيق'), t('تنزيلات'), t('أشخاص مختلفون')], Object.entries(s.dl || {}).map(([k, v]) => [k, A.fmtNum(v.n), A.fmtNum(v.u)]))));
    root.appendChild(g);
    const vids = Object.entries(s.videos || {});
    root.appendChild(U.card('🎬 ' + t('الفيديوهات'), vids.length ? vids.map(([k, v]) => h('div', { class: 'sub-card' }, h('b', { dir: 'ltr', text: k }), h('p', { class: 'muted', text: t('مشاهدون') + ': ' + v.viewers + ' · ' + t('إجمالي المشاهدة') + ': ' + A.fmtDur(v.total) + ' · ' + t('المتوسط') + ': ' + A.fmtDur(v.avg) + (v.dur ? ' · ' + t('مدة الفيديو') + ': ' + A.fmtDur(v.dur) : '') }))) : U.empty(t('لا توجد مشاهدات بعد'))));
    root.appendChild(h('p', { class: 'hint', text: t('الزائر يُعرَّف ببصمة يومية مجهولة (تتغيّر كل يوم ولا يمكن عكسها)، دون ملفات تعريف ارتباط. يُحترم Do Not Track و Global Privacy Control، ولا تُحسب الروبوتات.') }));
    return root;
  }, 'stats:read');
})();

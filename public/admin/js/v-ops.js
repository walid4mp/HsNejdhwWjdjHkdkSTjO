/* WHSTO admin — operations: media library, publish & versions, messages inbox, audit log */
(function () {
  'use strict';
  const A = window.A, h = A.h, t = A.t, U = A.ui;
  const json = (m, p, b) => A.api(m, p, b);
  const extOf = u => (String(u).split('?')[0].split('.').pop() || '').toLowerCase();
  const kindOf = u => (extOf(u) === 'apk' ? 'apk' : /^(mp4|webm)$/.test(extOf(u)) ? 'video' : 'image');
  const download = (name, blob) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); };
  const copy = async txt => { try { await navigator.clipboard.writeText(txt); A.toast(t('تم النسخ')); } catch (e) { A.toast(txt); } };

  // ------------------------------------------------------------------ media library
  A.route('/media', async ({ query }) => {
    const canW = A.can('content:write'); const tab = ['image', 'video', 'apk'].includes(query.k) ? query.k : '';
    const r = await json('GET', '/api/admin/uploads'); const items = r.items.filter(i => !tab || kindOf(i.url) === tab);
    const root = h('div', { class: 'page' });
    const fi = h('input', { type: 'file', multiple: true, class: 'hidden', accept: 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,.apk,.mp4,.webm' });
    const prog = h('div', { class: 'progress hidden' }, h('i')); const log = h('div', { class: 'list' });
    fi.addEventListener('change', async () => {
      const files = Array.from(fi.files); fi.value = ''; if (!files.length) return; prog.classList.remove('hidden');
      for (const f of files) {
        prog.firstChild.style.width = '0%';
        try { const u = await A.upload(f, 'auto', p => { prog.firstChild.style.width = Math.round(p * 100) + '%'; }); log.appendChild(h('div', { class: 'sub-card' }, h('b', { dir: 'ltr', text: u.url }), h('small', { class: 'muted', dir: 'ltr', text: A.fmtBytes(u.size) + ' · SHA-256: ' + u.sha256 }))); }
        catch (e) { A.toast(f.name + ': ' + e.message, 'err'); }
      }
      prog.classList.add('hidden'); A.toast(t('انتهى الرفع')); setTimeout(() => A.render(), 1200);
    });
    root.appendChild(U.head(t('مكتبة الوسائط'), canW ? U.btn('⬆ ' + t('رفع ملفات'), () => fi.click(), 'pri') : null, fi));
    if (A.can('media:write')) {
      const st = await json('GET', '/api/admin/storage').catch(() => null);
      if (st) root.appendChild(U.card('☁️ ' + t('التخزين'), st.r2.enabled
        ? h('div', { class: 'list-c' }, h('p', null, U.chip('Cloudflare R2 ✓', 'ok'), ' ', h('span', { class: 'muted', dir: 'ltr', text: st.r2.publicUrl })), h('p', { class: 'hint', text: t('كل ملف يُرفع يُحفظ في R2 أيضًا، وتستخدم صفحات الموقع رابطه العام.') }),
          A.can('storage:test') ? h('div', { class: 'quick' }, U.btn('🧪 ' + t('اختبار R2 (رفع، قراءة، حذف)'), async ev => { const b = ev.currentTarget; b.disabled = true; try { const r = await json('POST', '/api/admin/storage/test'); A.toast(r.ok ? t('نجح اختبار R2: الرفع والقراءة العامة والحذف') : t('فشل اختبار R2') + ': ' + (r.error || '') + ' (write ' + (r.write ? '✓' : '✗') + ', read ' + (r.publicRead ? '✓' : '✗') + ', delete ' + (r.delete ? '✓' : '✗') + ')', r.ok ? 'ok' : 'err'); } catch (e) { A.err(e); } b.disabled = false; }, 'sm')) : null)
        : h('div', { class: 'list-c' }, h('p', null, U.chip(t('تخزين محلي على الخادم'), 'mut')), h('p', { class: 'hint', text: t('R2 غير مُعدّ. الملفات المرفوعة لا تظهر على whsto.com (GitHub Pages) إلا بعد نشر الموقع. لتفعيل R2 اضبط: {v}', { v: (st.r2.missing || []).join(', ') }) }))));
    }
    root.appendChild(h('p', { class: 'hint', text: t('الصور: JPG/PNG/WebP/GIF — الفيديو: MP4/WebM — التطبيقات: APK. يُفحص محتوى كل ملف (لا يكفي الامتداد) ويُعطى اسمًا آمنًا. لا يُحذف ملف مستخدم في المحتوى.') }));
    root.appendChild(prog); root.appendChild(log);
    root.appendChild(U.tabs([{ id: '', label: t('الكل') }, { id: 'image', label: t('صور') }, { id: 'video', label: t('فيديو') }, { id: 'apk', label: 'APK' }], tab, id => '#/media' + (id ? '?k=' + id : '')));
    const grid = h('div', { class: 'lib-g' });
    if (!items.length) grid.appendChild(U.empty(t('لا توجد ملفات مرفوعة بعد')));
    for (const i of items) {
      const k = kindOf(i.url);
      grid.appendChild(h('div', { class: 'lib-i' },
        k === 'apk' ? h('span', { class: 'big', text: '📦' }) : k === 'video' ? h('video', { src: i.url, muted: true, preload: 'metadata' }) : h('img', { src: i.url, alt: '', loading: 'lazy' }),
        h('small', { dir: 'ltr', text: i.name }), h('small', { class: 'muted', text: A.fmtBytes(i.size) + ' · ' + A.fmtTime(i.ts) }), i.used ? U.chip(t('مستخدم'), 'ok') : U.chip(t('غير مستخدم'), 'mut'),
        h('div', { class: 'app-act' }, U.btn('📋', () => copy(location.origin + i.url), 'sm', { title: t('نسخ الرابط'), 'aria-label': t('نسخ الرابط') }), h('a', { class: 'btn sm', href: i.url, target: '_blank', rel: 'noopener', 'aria-label': t('فتح') }, '↗'),
          canW ? U.btn('🗑', async () => { const ok = await A.confirm(t('حذف الملف نهائيًا؟') + '\n' + i.name, { danger: true, ok: t('حذف') }); if (!ok) return; try { await json('DELETE', '/api/admin/uploads/' + encodeURIComponent(i.name)); A.toast(t('تم الحذف')); A.render(); } catch (e) { A.err(e); } }, 'sm danger', { disabled: i.used ? true : null, title: i.used ? t('الملف مستخدم في المحتوى') : t('حذف'), 'aria-label': t('حذف') }) : null)));
    }
    root.appendChild(U.card(null, grid));
    return root;
  }, 'content:read');

  // ------------------------------------------------------------------ publish / versions / backup
  const diffRow = d => {
    const mark = v => (v === '+' ? t('جديد') : v === '-' ? t('محذوف') : v);
    return h('div', { class: 'diff-i' }, h('span', { class: 'p', text: d.p }), d.b !== '' ? h('span', { class: 'b', text: mark(d.b) }) : null, d.a !== '' ? h('span', { class: 'a', text: mark(d.a) }) : null);
  };
  A.diffRow = diffRow;
  A.route('/publish', async () => {
    const [ch, vs] = await Promise.all([json('GET', '/api/admin/changes'), json('GET', '/api/admin/versions')]);
    const canP = A.can('content:publish'), canR = A.can('versions:restore'), canB = A.can('backup:export'), canD = A.can('deploy:run');
    const dep = await json('GET', '/api/admin/deploy' + (canD ? '?pages=1' : '')).catch(() => null);
    const root = h('div', { class: 'page' }, U.head(t('النشر والنسخ'), U.btn('👁 ' + t('معاينة المسودة'), () => U.open('/preview/'), ''), h('a', { class: 'btn', href: '/', target: '_blank', rel: 'noopener' }, '🌐 ' + t('الموقع المنشور'))));
    if (ch.dirty) root.appendChild(h('div', { class: 'banner warn' }, h('span', { text: '✏️ ' + t('توجد تغييرات غير منشورة. الزوار لا يرونها حتى تضغط «نشر الآن».') }),
      canP ? h('div', { class: 'banner-a' }, U.btn('🚀 ' + t('نشر الآن'), publish, 'sm pri'), U.btn(t('تجاهل المسودة'), discard, 'sm danger')) : null));
    else root.appendChild(h('div', { class: 'banner ok' }, '✅ ' + t('المسودة مطابقة للموقع المنشور.') + (vs.publishedAt ? ' ' + t('آخر نشر') + ': ' + A.fmtTime(vs.publishedAt) : '')));
    async function publish() {
      const ok = await A.confirm(t('سيُنشر {n} تغيير(ات) للزوار فورًا. تُحفظ نسخة من الحالة الحالية للتراجع عند الحاجة. متابعة؟', { n: ch.items.length }), { ok: t('نشر الآن') });
      if (!ok) return; try { const r = await json('POST', '/api/admin/publish', { confirm: true }); A.toast(r.deploy === 'started' ? t('تم النشر، وبدأ رفع الموقع إلى GitHub Pages') : t('تم النشر — التغييرات ظاهرة الآن للزوار')); A.render(); return r; } catch (e) { A.err(e); }
    }
    async function discard() {
      const ok = await A.confirm(t('ستُحذف كل التغييرات غير المنشورة ويعود المحرر إلى النسخة المنشورة. لا يمكن التراجع. متابعة؟'), { danger: true, ok: t('تجاهل المسودة') });
      if (!ok) return; try { await json('POST', '/api/admin/discard', { confirm: true }); A.toast(t('تم تجاهل المسودة')); A.render(); } catch (e) { A.err(e); }
    }
    if (ch.items.length) root.appendChild(U.card(t('التغييرات غير المنشورة'), h('div', { class: 'diff' }, ch.items.map(diffRow)), ch.items.length >= 40 ? h('p', { class: 'hint', text: t('تُعرض أول 40 تغييرًا فقط.') }) : null));

    // GitHub Pages: the public whsto.com is a static copy of the PUBLISHED content, committed to the repository by this server
    if (dep) {
      const l = dep.last; const body = h('div', { class: 'list-c' });
      if (!dep.enabled) body.append(h('p', { class: 'muted', text: t('النشر إلى GitHub Pages غير مُعدّ على هذا الخادم، لذلك لا يتغيّر whsto.com من هنا.') }),
        h('p', { class: 'hint', text: t('اضبط على الخادم: {v} (رمز GitHub دقيق الصلاحيات لهذا المستودع فقط، بصلاحية Contents: Read and write).', { v: (dep.missing || ['GITHUB_REPO', 'GITHUB_TOKEN']).join(', ') }) }));
      else {
        body.append(h('dl', { class: 'kv' }, [[t('المستودع'), dep.repo + ' @ ' + dep.branch], [t('نشر تلقائي بعد كل نشر'), dep.auto ? t('نعم') : t('لا')], [t('آخر نشر'), l ? A.fmtTime(l.at) : '—'],
          [t('النتيجة'), l ? (l.ok ? (l.changed ? t('تم: {n} ملف مرفوع، {d} محذوف', { n: l.uploaded, d: l.deleted }) : t('لا تغييرات — الموقع مطابق')) : t('فشل') + ': ' + (l.error || '')) : '—'],
          [t('الإيداع'), l && l.commit ? l.commit.slice(0, 12) : '—'], [t('حالة بناء GitHub Pages'), dep.pages ? (dep.pages.status || '—') + (dep.pages.commit ? ' · ' + String(dep.pages.commit).slice(0, 7) : '') : '—']].map(r => [h('dt', { text: r[0] }), h('dd', { dir: 'auto', text: r[1] })])));
        if (dep.running) body.appendChild(h('p', { class: 'banner info', text: '⏳ ' + t('النشر جارٍ الآن…') }));
        if (canD) body.appendChild(h('div', { class: 'quick' }, U.btn('🚀 ' + t('نشر الموقع إلى GitHub Pages'), async ev => {
          const b = ev.currentTarget;
          const ok = await A.confirm(t('سيُبنى الموقع من المحتوى المنشور (وليس المسودة) ويُرفع إلى {r} فرع {b}. يحتفظ GitHub بكل إيداع سابق، فيمكن التراجع بإعادة نشر نسخة سابقة. متابعة؟', { r: dep.repo, b: dep.branch }), { ok: t('نشر') });
          if (!ok) return; b.disabled = true;
          try { const r = await json('POST', '/api/admin/deploy', { confirm: true }); A.toast(r.changed ? t('تم الرفع إلى GitHub Pages. يظهر التحديث على whsto.com خلال دقيقة أو دقيقتين.') : t('لا تغييرات — الموقع مطابق')); A.render(); } catch (e) { A.err(e); b.disabled = false; }
        }, 'pri')));
      }
      root.appendChild(U.card('🌐 ' + t('النشر إلى GitHub Pages'), body));
    }

    // embedded preview
    const pv = h('div', { class: 'hidden' }); const frame = h('iframe', { class: 'pvframe', title: t('معاينة'), src: 'about:blank' });
    const wSel = h('select', { 'aria-label': t('عرض') }, [['100%', t('سطح المكتب')], ['420px', t('جوال')]].map(o => h('option', { value: o[0], text: o[1] })));
    wSel.addEventListener('change', () => { frame.style.maxWidth = wSel.value; frame.style.margin = wSel.value === '100%' ? '0' : '0 auto'; frame.style.display = 'block'; });
    pv.append(h('div', { class: 'quick' }, wSel, U.btn('↻', () => { frame.src = '/preview/?r=' + Date.now(); }, 'sm', { 'aria-label': t('تحديث') })), frame);
    root.appendChild(U.card(t('معاينة المسودة هنا'), U.btn(t('إظهار/إخفاء المعاينة'), () => { pv.classList.toggle('hidden'); if (!pv.classList.contains('hidden') && frame.src === 'about:blank') frame.src = '/preview/'; }, 'sm'), pv));

    // versions
    root.appendChild(U.card(t('النسخ السابقة'), h('p', { class: 'hint', text: t('تُحفظ نسخة تلقائيًا قبل كل نشر أو استعادة (آخر 30 نسخة). الاستعادة للمالك فقط، وتجعل النسخة المختارة هي المنشورة.') }),
      U.table([t('التاريخ'), t('بواسطة'), t('ملاحظة'), t('التطبيقات'), ''], vs.items.map(v => [A.fmtTime(v.ts), v.by || '—', v.note || '', String(v.apps),
        canR ? U.btn('↩ ' + t('استعادة'), async () => {
          const ok = await A.confirm(t('ستُستعاد هذه النسخة وتصبح هي المنشورة والمسودة. تُحفظ نسخة من الحالة الحالية أولًا. متابعة؟'), { danger: true, ok: t('استعادة') });
          if (!ok) return; try { await json('POST', '/api/admin/versions/' + encodeURIComponent(v.id) + '/restore', { confirm: true }); A.toast(t('تمت الاستعادة')); A.render(); } catch (e) { A.err(e); }
        }, 'sm danger') : ''
      ]))));
    if (canB) root.appendChild(U.card(t('نسخة احتياطية'), h('p', { class: 'hint', text: t('ملف JSON يحوي المحتوى المنشور والمسودة (بدون كلمات مرور أو أسرار). احتفظ به خارج الخادم.') }),
      U.btn('⬇ ' + t('تنزيل نسخة احتياطية'), async () => { try { const r = await json('GET', '/api/admin/backup'); download('whsto-backup-' + new Date().toISOString().slice(0, 10) + '.json', new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' })); } catch (e) { A.err(e); } }, '')));
    return root;
  }, 'content:read');

  // ------------------------------------------------------------------ messages inbox
  A.route('/messages', async ({ query }) => {
    const unreadOnly = query.f === 'unread'; const r = await json('GET', '/api/admin/messages' + (unreadOnly ? '?unread=1' : ''));
    const canM = A.can('messages:mark'), canD = A.can('messages:delete');
    const root = h('div', { class: 'page' }, U.head(t('الرسائل') + (r.unread ? ' (' + r.unread + ')' : '')));
    root.appendChild(U.tabs([{ id: 'all', label: t('الكل') }, { id: 'unread', label: t('غير المقروءة') }], unreadOnly ? 'unread' : 'all', id => '#/messages' + (id === 'unread' ? '?f=unread' : '')));
    root.appendChild(h('p', { class: 'hint', text: t('رسائل نموذج «اتصل بنا». تُحفظ على الخادم فقط ولا تُرسل إلى أي خدمة خارجية.') }));
    if (!r.items.length) root.appendChild(U.empty(t('لا توجد رسائل')));
    for (const m of r.items) {
      root.appendChild(h('article', { class: 'msg' + (m.read ? '' : ' unread') },
        h('div', { class: 'msg-h' }, h('div', null, h('b', { text: m.name }), ' ', h('a', { class: 'muted', href: 'mailto:' + m.email, dir: 'ltr', text: m.email })), h('small', { class: 'muted', text: A.fmtTime(m.ts) })),
        h('div', { class: 'msg-b', text: m.message }),
        h('div', { class: 'app-act' }, h('a', { class: 'btn sm pri', href: 'mailto:' + m.email + '?subject=' + encodeURIComponent('Re: WHSTO') }, '↩ ' + t('رد')),
          canM ? U.btn(m.read ? t('تعليم كغير مقروءة') : '✓ ' + t('تعليم كمقروءة'), async () => { try { await json('POST', '/api/admin/messages/' + encodeURIComponent(m.id) + '/read', { read: !m.read }); A.render(); if (A.refreshBell) A.refreshBell(); } catch (e) { A.err(e); } }, 'sm') : null,
          canD ? U.btn('🗑 ' + t('حذف'), async () => { const ok = await A.confirm(t('حذف هذه الرسالة نهائيًا؟'), { danger: true, ok: t('حذف') }); if (!ok) return; try { await json('DELETE', '/api/admin/messages/' + encodeURIComponent(m.id)); A.toast(t('تم الحذف')); A.render(); if (A.refreshBell) A.refreshBell(); } catch (e) { A.err(e); } }, 'sm danger') : null)));
    }
    return root;
  }, 'messages:read');

  // ------------------------------------------------------------------ audit log (owner)
  A.route('/audit', async ({ query }) => {
    const f = { actor: query.actor || '', action: query.action || '', q: query.q || '', from: query.from || '', to: query.to || '', offset: Math.max(0, +query.offset || 0) }; const LIM = 100;
    const qs = new URLSearchParams(); for (const k of ['actor', 'action', 'q', 'from', 'to']) if (f[k]) qs.set(k, f[k]); qs.set('limit', LIM); qs.set('offset', f.offset);
    const r = await json('GET', '/api/admin/audit?' + qs.toString());
    const root = h('div', { class: 'page' }, U.head(t('سجل العمليات')));
    const act = h('select', { 'aria-label': t('الإجراء') }, h('option', { value: '', text: t('كل الإجراءات') }), Object.keys(A.ACT).map(k => h('option', { value: k, text: t(A.ACT[k]) }))); act.value = f.action;
    const inp = (ph, v, type) => h('input', { type: type || 'text', placeholder: ph, value: v, 'aria-label': ph });
    const actor = inp(t('البريد'), f.actor), q = inp(t('بحث'), f.q), from = inp(t('من'), f.from.slice(0, 10), 'date'), to = inp(t('إلى'), f.to.slice(0, 10), 'date');
    const go = off => { const p = new URLSearchParams(); if (actor.value) p.set('actor', actor.value.trim()); if (act.value) p.set('action', act.value); if (q.value) p.set('q', q.value.trim()); if (from.value) p.set('from', from.value); if (to.value) p.set('to', to.value + 'T23:59:59'); if (off) p.set('offset', off); A.go('#/audit' + (p.toString() ? '?' + p.toString() : '')); };
    root.appendChild(U.card(t('تصفية'), h('div', { class: 'row3' }, U.field(t('البريد'), actor), U.field(t('الإجراء'), act), U.field(t('بحث'), q), U.field(t('من'), from), U.field(t('إلى'), to)),
      h('div', { class: 'quick' }, U.btn(t('تطبيق'), () => go(0), 'sm pri'), U.btn(t('مسح'), () => A.go('#/audit'), 'sm'),
        U.btn('⬇ CSV', () => {
          const rows = [['time', 'user', 'role', 'action', 'target', 'ip', 'changes']].concat(r.items.map(e => [new Date(e.ts).toISOString(), e.email, e.role, e.action, e.target, e.ip, (e.changes || []).map(c => c.p + ': ' + c.b + ' -> ' + c.a).join(' | ')]));
          const esc = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; download('whsto-audit.csv', new Blob(['﻿' + rows.map(x => x.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }));
        }, 'sm'))));
    root.appendChild(U.card(t('النتائج') + ' (' + A.fmtNum(r.total) + ')', U.table([t('الوقت'), t('المستخدم'), t('الإجراء'), t('الهدف'), t('التفاصيل'), 'IP'], r.items.map(e => [A.fmtTime(e.ts), h('div', null, e.email || '—', h('div', { class: 'muted', text: e.role })), A.actLabel(e.action), h('span', { class: 'mono', dir: 'ltr', text: e.target }),
      (e.changes || []).length ? h('div', { class: 'diff' }, e.changes.map(A.diffRow)) : '', h('span', { class: 'mono', dir: 'ltr', text: e.ip || '' })]), 'wide'),
      h('div', { class: 'quick' }, f.offset > 0 ? U.btn('← ' + t('السابق'), () => go(Math.max(0, f.offset - LIM)), 'sm') : null, f.offset + LIM < r.total ? U.btn(t('التالي') + ' →', () => go(f.offset + LIM), 'sm') : null)));
    return root;
  }, 'audit:read');
})();

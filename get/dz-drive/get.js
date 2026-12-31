'use strict';
// The APK is larger than one file may be on this host. It is kept in parts: they are fetched one by one, checked, stored in the browser
// so that a lost connection or a closed page continues where it stopped, and then saved as one file.
(async () => {
  const $ = id => document.getElementById(id), q = new URLSearchParams(location.search).get('l'), from = (document.referrer.match(/\/(en|fr)\//) || [])[1];
  const own = document.referrer.startsWith(location.origin), nav = (navigator.language || '').slice(0, 2);
  const L = ['ar', 'en', 'fr'].includes(q) ? q : from || (own ? 'ar' : ['en', 'fr'].includes(nav) ? nav : 'ar'), T = {
    ar: { load: 'جارٍ التحميل، أبقِ الصفحة مفتوحة', off: 'انقطع الاتصال. سيكمل التحميل وحده عند عودته', join: 'جارٍ تجهيز الملف…', done: 'اكتمل التحميل. افتح الملف من التنزيلات لتثبيته', bad: 'تعذّر التحميل. حاول مرة أخرى', space: 'لا توجد مساحة كافية في الهاتف. وفّر 600 ميغابايت ثم حاول', app: 'المتصفح داخل هذا التطبيق قد يمنع التحميل. افتح الصفحة في Chrome', go: 'تحميل اللعبة', again: 'حفظ الملف مرة أخرى', retry: 'إعادة المحاولة', back: 'صفحة اللعبة', tip: 'إذا انقطع الإنترنت أو أُغلقت الصفحة، افتحها من جديد وسيكمل التحميل من حيث توقف. قد يطلب هاتفك السماح بالتثبيت من المتصفح.' },
    en: { load: 'Downloading. Keep this page open', off: 'Connection lost. The download will continue when it is back', join: 'Preparing the file…', done: 'Download complete. Open the file from Downloads to install it', bad: 'The download failed. Try again', space: 'Not enough space on the phone. Free 600 MB and try again', app: 'The browser inside this app may block downloads. Open this page in Chrome', go: 'Download the game', again: 'Save the file again', retry: 'Try again', back: 'Game page', tip: 'If the connection drops or the page closes, open it again and the download continues where it stopped. Your phone may ask you to allow installs from your browser.' },
    fr: { load: 'Téléchargement en cours. Gardez cette page ouverte', off: 'Connexion perdue. Le téléchargement reprendra à son retour', join: 'Préparation du fichier…', done: 'Téléchargement terminé. Ouvrez le fichier depuis Téléchargements pour l’installer', bad: 'Le téléchargement a échoué. Réessayez', space: 'Espace insuffisant. Libérez 600 Mo puis réessayez', app: 'Le navigateur de cette application peut bloquer le téléchargement. Ouvrez la page dans Chrome', go: 'Télécharger le jeu', again: 'Enregistrer à nouveau', retry: 'Réessayer', back: 'Page du jeu', tip: 'Si la connexion est coupée ou la page fermée, rouvrez-la : le téléchargement reprend où il s’était arrêté. Votre téléphone peut demander d’autoriser l’installation depuis le navigateur.' } }[L];
  document.documentElement.lang = L; document.documentElement.dir = L === 'ar' ? 'rtl' : 'ltr'; $('tip').textContent = T.tip; $('back').textContent = T.back; $('back').href = (L === 'ar' ? '' : '/' + L) + '/apps/dz-drive/';
  const say = t => { $('say').textContent = t; }, wait = ms => new Promise(r => { const t = setTimeout(r, ms); addEventListener('online', () => { clearTimeout(t); r(); }, { once: true }); });
  const button = (t, f) => { $('go').textContent = t; $('go').hidden = false; $('go').onclick = () => { $('go').hidden = true; f(); }; };
  let list, box = null, url = '';
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const show = n => { $('bar').value = n / list.size; $('num').textContent = `${(n / 1e6).toFixed(0)} / ${(list.size / 1e6).toFixed(0)} MB · ${Math.floor(n / list.size * 100)}%`; };
  const save = () => { const a = document.createElement('a'); a.href = url; a.download = list.file; document.body.append(a); a.click(); a.remove(); };
  async function part([name, size, sum], before) {
    const key = `/get/dz-drive/${list.version}/${name}`; const old = box && await box.match(key); if (old) { const b = await old.blob(); if (b.size === size) return b; await box.delete(key); }
    for (let bad = 0; ;) {
      const stop = new AbortController(); let dog = 0; const alive = () => { clearTimeout(dog); dog = setTimeout(() => stop.abort(), 30000); };
      try {
        alive(); const r = await fetch(key + '?h=' + sum.slice(0, 10), { signal: stop.signal }); if (!r.ok) throw Object.assign(new Error('http'), { http: r.status });
        const rd = r.body.getReader(), c = []; let n = 0; for (;;) { const x = await rd.read(); if (x.done) break; alive(); c.push(x.value); n += x.value.length; show(before + Math.min(n, size)); say(T.load); }
        const b = new Blob(c); if (b.size !== size || hex(await crypto.subtle.digest('SHA-256', await b.arrayBuffer())) !== sum) throw Object.assign(new Error('sum'), { http: 1 });
        if (box) try { await box.put(key, new Response(b)); return await (await box.match(key)).blob(); } catch (e) { if (e.name === 'QuotaExceededError') throw e; box = null; }
        return b;
      } catch (e) { if (e.name === 'QuotaExceededError') throw e; if (e.http && ++bad > 5) throw e; show(before); say(T.off); await wait(4000); } finally { clearTimeout(dog); }
    }
  }
  async function run() {
    let lock; try { lock = await navigator.wakeLock.request('screen'); } catch { /* not offered here */ }
    try {
      say(T.load); const b = []; let n = 0; for (const p of list.parts) { b.push(await part(p, n)); n += p[1]; show(n); }
      say(T.join); url = URL.createObjectURL(new Blob(b, { type: 'application/vnd.android.package-archive' })); save(); say(T.done); try { localStorage.setItem('dz-apk', list.sha256); } catch { /* private mode */ } button(T.again, function again() { save(); button(T.again, again); });
    } catch (e) { say(e.name === 'QuotaExceededError' ? T.space : T.bad); button(T.retry, run); } finally { lock?.release?.().catch(() => {}); }
  }
  async function start() {
    try { list = await (await fetch('list.json', { cache: 'no-cache' })).json(); } catch { say(T.bad); return button(T.retry, start); }
    $('ver').textContent = `Android · ${list.version} · ${(list.size / 1e6).toFixed(0)} MB`; show(0);
    try { box = await caches.open('dz-apk-' + list.sha256.slice(0, 12)); for (const k of await caches.keys()) if (k.startsWith('dz-apk-') && k !== 'dz-apk-' + list.sha256.slice(0, 12)) await caches.delete(k); } catch { box = null; }
    let had = ''; try { had = localStorage.getItem('dz-apk'); } catch { /* private mode */ }
    if (had === list.sha256) { try { for (const k of await box.keys()) await box.delete(k); localStorage.removeItem('dz-apk'); } catch { /* nothing kept */ } return button(T.go, run); } // it was saved before: free the browser's copy
    if (/FBAN|FBAV|Instagram|musical_ly|Bytedance|TikTok|Snapchat|; wv\)/i.test(navigator.userAgent)) { say(T.app); return button(T.go, run); }
    run();
  }
  start();
})();

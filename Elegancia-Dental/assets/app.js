(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const D = JSON.parse($('#data').textContent), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const hm = m => String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);

  /* ---- clinic time (Africa/Algiers, whatever the visitor's clock zone is) ---- */
  function now() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Algiers', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date()).map(x => [x.type, x.value]));
    const date = new Date(Date.UTC(+p.year, p.month - 1, +p.day));
    return { date, day: date.getUTCDay(), min: +p.hour * 60 + +p.minute };
  }
  function status() {
    const n = now(), h = D.hours[n.day], open = !!h && n.min >= h[0] && n.min < h[1]; let text;
    if (open) { const left = h[1] - n.min, o = { h: left / 60 | 0, m: left % 60 }; text = fill(D.t.open, { d: fill(o.h ? D.t.hm : D.t.mm, o) }); }
    else if (h && n.min < h[0]) text = fill(D.t.shutToday, { h: hm(h[0]) });
    else { let d = n.day; do d = (d + 1) % 7; while (!D.hours[d]); text = fill(D.t.shut, { day: D.lang === 'fr' ? D.days[d].toLowerCase() : D.days[d], h: hm(D.hours[d][0]) }); }
    $$('[data-status]').forEach(e => { e.hidden = false; e.classList.toggle('open', open); const s = $('span', e); if (s.textContent !== text) s.textContent = text; });
    $$('[data-day]').forEach(r => { const on = +r.dataset.day === n.day, u = $('u', r); r.classList.toggle('now', on); $('em', r).hidden = !on; u.hidden = !(on && n.min >= 540 && n.min <= 1140); u.style.insetInlineStart = (n.min - 540) / 6 + '%'; });
  }
  status(); setInterval(status, 20000); document.addEventListener('visibilitychange', () => document.hidden || status());

  /* ---- small things ---- */
  $$('#menu a').forEach(a => a.addEventListener('click', () => $('#menu').hidePopover && $('#menu').hidePopover()));
  $$('[data-lang]').forEach(a => a.addEventListener('click', () => { a.href = a.href.split(/[?#]/)[0] + location.search + location.hash; }));
  if (navigator.clipboard) $$('[data-copy]').forEach(b => { b.hidden = false; const t = b.textContent; b.addEventListener('click', () => navigator.clipboard.writeText(b.dataset.copy).then(() => { b.textContent = D.t.copied; setTimeout(() => { b.textContent = t; }, 1800); }, () => {})); });
  const spy = $$('.links a').map(a => [a, a.hash && location.pathname === a.pathname && $(a.hash)]).filter(x => x[1]);
  if (spy.length) { const io = new IntersectionObserver(es => es.forEach(e => { const a = spy.find(x => x[1] === e.target)[0]; e.isIntersecting ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); }), { rootMargin: '-45% 0px -50%' }); spy.forEach(x => io.observe(x[1])); }
  const c = $('[data-count]');
  if (c && !calm.matches) { const end = +c.dataset.count, last = c.textContent; const io = new IntersectionObserver(es => { if (!es[0].isIntersecting) return; io.disconnect(); const t0 = performance.now(); (function f(t) { const k = Math.min(1, Math.max(0, t - t0) / 1100), v = end * (1 - (1 - k) ** 4); c.textContent = k < 1 ? v.toFixed(1).replace('.', last[1]) : last; if (k < 1) requestAnimationFrame(f); })(t0); }, { threshold: .6 }); io.observe(c); }
  $$('[data-zoom]').forEach(b => b.addEventListener('click', () => {
    const list = $$('[data-zoom] img'), d = document.createElement('dialog'); let i = list.indexOf($('img', b)); d.className = 'zoom';
    const im = document.createElement('img'), x = document.createElement('button'); x.type = 'button'; x.textContent = D.t.close; x.className = 'btn small';
    const show = () => { im.src = list[i].src; im.alt = list[i].alt; }, go = n => { i = (i + n + list.length) % list.length; document.startViewTransition && !calm.matches ? document.startViewTransition(show) : show(); };
    show(); d.append(im, x); document.body.append(d); d.showModal(); x.onclick = () => d.close(); d.onclose = () => { d.remove(); b.focus(); }; d.onclick = e => { if (e.target === d) d.close(); };
    im.onclick = () => go(1); d.onkeydown = e => { const s = document.dir === 'rtl' ? -1 : 1; if (e.key === 'ArrowRight') go(s); if (e.key === 'ArrowLeft') go(-s); };
  }));

  /* ---- booking ---- */
  const F = $('#book');
  if (F) {
    const N = now(), box = $('.days'), sel = F.elements.time, clean = (s, n) => s.normalize('NFC').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\n{2,}/g, '\n').trim().slice(0, n);
    const iso = d => d.toISOString().slice(0, 10), dm = d => String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
    const slots = d => { const h = D.hours[d.getUTCDay()], o = []; if (h) for (let m = h[0]; m <= h[1] - 30; m += 30) if (iso(d) !== iso(N.date) || m > N.min + 30) o.push(m); return o; };
    for (let i = 0, k = 0; k < 12; i++) {
      const d = new Date(+N.date + i * 864e5); if (!slots(d).length) continue; k++;
      const l = document.createElement('label'), r = document.createElement('input'), s = document.createElement('span'), b = document.createElement('b'); r.type = 'radio'; r.name = 'day'; r.value = iso(d);
      b.textContent = i ? D.days[d.getUTCDay()] : D.today; s.append(b, dm(d)); l.append(r, s); box.append(l);
    }
    const q = new URLSearchParams(location.search).get('besoin'), pre = q && $$('[name=need]').find(r => r.value === q); if (pre) pre.checked = true;
    const val = n => (F.elements[n] && F.elements[n].value) || '';
    const times = () => { const v = val('day'); if (!v) return; const old = sel.value; sel.disabled = false; sel.replaceChildren(new Option(D.any, ''), ...slots(new Date(v)).map(m => new Option(hm(m), hm(m)))); sel.value = old; if (sel.selectedIndex < 0) sel.value = ''; };
    const message = () => {
      const l = +val('ml'), M = D.msg[l], d = val('day') && new Date(val('day')), note = clean(val('note'), 400);
      return [M.hi, '', `${M.name}${l ? ':' : ' :'} ${clean(val('name'), 80) || '…'}`, `${M.tel}${l ? ':' : ' :'} ${clean(val('tel'), 20) || '…'}`, `${M.need}${l ? ':' : ' :'} ${val('need') ? D.needs[val('need')][l] : '…'}`, `${M.day}${l ? ':' : ' :'} ${d ? `${D.msgDays[l][d.getUTCDay()]} ${dm(d)}/${d.getUTCFullYear()}` : '…'}`, `${M.time}${l ? ':' : ' :'} ${val('time') || M.any}`, ...(note ? [`${M.note}${l ? ':' : ' :'} ${note}`] : []), '', M.end].join('\n');
    };
    const draw = () => { const m = $('#msg'); m.textContent = message(); m.dir = val('ml') === '1' ? 'rtl' : 'ltr'; m.lang = val('ml') === '1' ? 'ar' : 'fr'; };
    const checks = {
      need: () => val('need') ? '' : D.err.need, day: () => val('day') ? '' : D.err.day,
      name: () => /\p{L}.*\p{L}/u.test(clean(val('name'), 80)) && !/https?:|www\./i.test(val('name')) ? '' : D.err.name,
      tel: () => { const n = val('tel').replace(/[\s().-]/g, ''); return /^(0[2-7]\d{7,8}|(\+|00)213[2-7]\d{7,8}|(\+|00)(?!213)[1-9]\d{7,13})$/.test(n) ? '' : D.err.tel; },
      note: () => /https?:|www\.|<\/?a\b/i.test(val('note')) ? D.err.link : '',
    };
    const mark = k => { const f = $(`[data-f=${k}]`), e = checks[k](); $('.err', f).textContent = e; $$('input:not([type=radio]),textarea', f).forEach(i => i.setAttribute('aria-invalid', String(!!e))); f.classList.toggle('bad', !!e); return !e; };
    F.addEventListener('input', e => { if (e.target.name === 'day') times(); draw(); $('.sent').hidden = true; const f = e.target.closest('.bad'); if (f) mark(f.dataset.f); });
    F.addEventListener('focusout', e => { const f = e.target.closest('.fld[data-f]'); if (f && e.target.value) mark(f.dataset.f); });
    F.addEventListener('submit', e => {
      e.preventDefault(); if (val('website')) return;
      const bad = Object.keys(checks).filter(k => !mark(k));
      if (bad.length) { const i = $('input,textarea', $(`[data-f=${bad[0]}]`)); i.focus({ preventScroll: true }); $(`[data-f=${bad[0]}]`).scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' }); return; }
      const u = `https://wa.me/${D.wa}?text=${encodeURIComponent(message())}`, s = $('.sent'); $('a', s).href = u; s.hidden = false; s.focus({ preventScroll: true }); s.scrollIntoView({ block: 'nearest' });
      window.open(u, '_blank', 'noopener');
    });
    addEventListener('pageshow', () => { times(); draw(); });
  }

  /* ---- champagne silk: one small fragment shader. The still picture under it is the same silk, so nothing is lost without WebGL ---- */
  const cv = $('[data-silk]');
  if (cv && !calm.matches && !(navigator.connection && navigator.connection.saveData)) {
    const gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' }); if (!gl) return;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }, P = gl.createProgram();
    gl.attachShader(P, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
    gl.attachShader(P, sh(gl.FRAGMENT_SHADER, `precision highp float;uniform vec2 r;uniform float t,m;
float H(vec2 p){float c=p.x*p.x*.42;float y=p.y-c;float w=sin(p.x*1.3+t*.11)*.16+sin(p.x*2.7-t*.07+y*1.6)*.07;y+=w;
return sin(y*7.+sin(p.x*.9+t*.09)*1.3)*.5+sin(y*13.-p.x*1.4+t*.06)*.22+sin(y*23.+p.x*2.2+sin(p.x*1.8)*1.5)*.07;}
void main(){vec2 p=(gl_FragCoord.xy-.5*r)/min(r.x,r.y*1.25);p.x*=m;float e=.004;float h=H(p);vec2 g=vec2(H(p+vec2(e,0.))-h,H(p+vec2(0.,e))-h)/e;
vec3 n=normalize(vec3(-g*.17,1.));vec3 l=normalize(vec3(-.35,.75,.62));float d=max(dot(n,l),0.);float s=pow(max(dot(reflect(-l,n),vec3(0.,0.,1.)),0.),16.);
vec3 a=vec3(.53,.39,.25),b=vec3(.83,.71,.52),c=vec3(.965,.925,.85);vec3 k=mix(a,b,smoothstep(.12,.6,d));k=mix(k,c,smoothstep(.5,.98,d));k+=s*vec3(.16,.14,.1);
k+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5)-.5)*.012;gl_FragColor=vec4(k,1.);}`));
    gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) return; gl.useProgram(P);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const A = gl.getAttribLocation(P, "a"); gl.enableVertexAttribArray(A); gl.vertexAttribPointer(A, 2, gl.FLOAT, false, 0, 0);
    const U = n => gl.getUniformLocation(P, n), ur = U('r'), ut = U('t'), um = U('m'); let on = false, last = 0, raf = 0, slow = 0;
    const size = () => { const b = cv.getBoundingClientRect(), k = Math.min(1, 1100 / Math.max(b.width, b.height)); cv.width = b.width * k; cv.height = b.height * k; gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(ur, cv.width, cv.height); gl.uniform1f(um, b.width > b.height ? 1 : 1.25); };
    const t0 = performance.now();
    const frame = t => { raf = 0; if (!on || document.hidden) return; raf = requestAnimationFrame(frame); if (t - last < 32) return; if (last && t - last > 120 && ++slow > 12) { on = false; return; } last = t; gl.uniform1f(ut, Math.max(0, t - t0) / 1000); gl.drawArrays(gl.TRIANGLES, 0, 3); cv.classList.add('lit'); };
    const wake = () => { last = 0; if (on && !raf && slow <= 12) raf = requestAnimationFrame(frame); };
    size(); addEventListener('resize', size); document.addEventListener('visibilitychange', wake); new IntersectionObserver(e => { on = e[0].isIntersecting; wake(); }).observe(cv);
  }
})();

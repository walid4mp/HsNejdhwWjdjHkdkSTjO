/* HAKO PHONE — source: hako-src/app.js. No server: the cart lives in this browser, orders are sent by the customer through WhatsApp. */
(() => {
  'use strict';
  const D = JSON.parse(document.getElementById('hk').textContent), T = D.t, WA = D.wa;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const mem = {};
  const load = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return k in mem ? mem[k] : d; } };
  const save = (k, v) => { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
  const el = (t, a = {}, ...c) => { const e = document.createElement(t); for (const k in a) k === 'text' ? e.textContent = a[k] : k.startsWith('on') ? e.addEventListener(k.slice(2), a[k]) : e.setAttribute(k, a[k]); e.append(...c); return e; };
  const money = n => D.lang === 'fr' ? n.toLocaleString('fr-FR').replace(/\s/g, ' ') + ' DA' : D.lang === 'en' ? n.toLocaleString('en-US') + ' DZD' : n.toLocaleString('en-US') + ' دج';
  const go = text => { const u = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(text); if (!window.open(u, '_blank', 'noopener')) { /* popups off or noopener: keep a visible link too */ } return u; };
  // cart: { slug: qty }, only known products and sane quantities are kept
  const clean = c => { const o = {}; for (const k in (c && typeof c === 'object' ? c : {})) { const q = Math.floor(Number(c[k])); if (Object.hasOwn(D.p, k) && q > 0) o[k] = Math.min(q, 20); } return o; };
  let cart = clean(load('hako.cart', {}));
  const count = () => Object.values(cart).reduce((a, b) => a + b, 0);
  const badge = () => $$('.cartb b').forEach(b => { b.textContent = count() || ''; });
  const put = () => { save('hako.cart', cart); badge(); };
  const toast = m => { $('.toast')?.remove(); const t = el('div', { class: 'toast', role: 'status', text: m }); document.body.append(t); setTimeout(() => t.remove(), 2200); };
  const add = (s, q = 1) => { cart = clean({ ...cart, [s]: (cart[s] || 0) + q }); put(); toast(T.added); };
  badge();
  addEventListener('storage', e => { if (e.key === 'hako.cart') { cart = clean(load('hako.cart', {})); badge(); drawCart(); } });
  $$('[data-add]').forEach(b => b.addEventListener('click', () => add(b.dataset.add, Number($('#q')?.textContent) || 1)));
  $('#theme')?.addEventListener('click', () => { const n = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = n; save('hako.theme', n); });
  // products page
  const list = $('#list');
  if (list) {
    let cat = 'all'; const q = $('#find');
    const norm = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u0652]/g, '').replace(/[أإآ]/g, 'ا');
    const run = () => { let n = 0; const w = norm(q.value.trim()).split(/\s+/).filter(Boolean); $$('.card', list).forEach(c => { const ok = (cat === 'all' || c.dataset.cat === cat) && w.every(x => norm(c.dataset.find).includes(x)); c.hidden = !ok; n += ok; }); $('#none').hidden = n > 0; };
    const pick = c => { cat = c; $$('.chips button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === c)); run(); };
    $$('.chips button').forEach(b => b.addEventListener('click', () => pick(b.dataset.c)));
    q.addEventListener('input', run); $('#clear').addEventListener('click', () => { q.value = ''; pick('all'); });
  }
  // product page
  $$('.th button').forEach(b => b.addEventListener('click', () => { const i = $('.shots img'); i.src = b.dataset.src; i.className = b.dataset.full ? 'full' : ''; $$('.th button').forEach(x => x.setAttribute('aria-pressed', x === b)); }));
  $$('[data-step]').forEach(b => b.addEventListener('click', () => { const s = $('#q'); s.textContent = Math.min(20, Math.max(1, Number(s.textContent) + Number(b.dataset.step))); }));
  $('#share')?.addEventListener('click', async () => { const u = location.href; try { if (navigator.share) await navigator.share({ title: document.title, url: u }); else { await navigator.clipboard.writeText(u); toast(T.copied); } } catch { /* cancelled */ } });
  $('#wa1')?.addEventListener('click', e => { const s = e.currentTarget.dataset.slug, n = Number($('#q').textContent); e.currentTarget.href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(T.hello + '\n' + D.p[s].n + ' × ' + n); });
  // map on demand
  $('#showmap')?.addEventListener('click', e => { const m = $('.map'); m.className = 'map on'; m.replaceChildren(el('iframe', { src: e.currentTarget.dataset.src, title: T.map, loading: 'lazy', referrerpolicy: 'no-referrer-when-downgrade' })); });
  // cart page
  const box = $('#cart');
  function sums() { let t = 0, open = false; for (const s in cart) D.p[s].p ? t += D.p[s].p * cart[s] : open = true; return { t, open }; }
  function drawCart() {
    if (!box) return; const k = Object.keys(cart); $('#empty').hidden = k.length > 0; $('#full').hidden = k.length === 0; box.replaceChildren();
    for (const s of k) { const p = D.p[s]; const set = n => { cart = clean({ ...cart, [s]: n }); put(); drawCart(); };
      box.append(el('div', { class: 'line' }, el('img', { src: p.i, alt: '' }), el('div', {}, el('a', { href: p.u, text: p.n }), el('div', { class: p.p ? 'pr' : 'ask', text: p.p ? money(p.p * cart[s]) : T.ask }), el('button', { class: 'rm', type: 'button', text: T.remove, onclick: () => set(0) })),
        el('div', { class: 'qty' }, el('button', { type: 'button', 'aria-label': T.less, text: '−', onclick: () => set(Math.max(1, cart[s] - 1)) }), el('span', { text: cart[s] }), el('button', { type: 'button', 'aria-label': T.more, text: '+', onclick: () => set(cart[s] + 1) })))); }
    const { t, open } = sums(); $('#total').textContent = t ? money(t) : T.ask; $('#openp').hidden = !(open && t);
  }
  drawCart();
  // forms -> WhatsApp
  const phone = v => { const d = v.replace(/[\s().-]/g, ''); return /^(\+213|00213|0)[5-7]\d{8}$/.test(d) || /^(\+213|00213|0)[2-4]\d{7}$/.test(d); };
  const check = f => { let bad = null; $$('[required]', f).forEach(i => { if (i.closest('[hidden]')) return; const v = i.value.trim(), ok = v && (i.type !== 'tel' || phone(v)); i.setAttribute('aria-invalid', !ok); if (!ok && !bad) bad = i; }); const e = $('.err', f); e.textContent = bad ? (bad.type === 'tel' && bad.value.trim() ? T.badphone : T.fill) : ''; bad?.focus(); return !bad; };
  const v = (f, n) => (f.elements[n]?.value || '').trim();
  const sent = (f, text) => { const u = go(text); const d = $('.sent', f.parentNode); d.hidden = false; $('a', d).href = u; d.scrollIntoView({ block: 'center' }); };
  const of = $('#order');
  if (of) {
    const sync = () => { const home = of.elements.way.value === 'home'; $('#addr').hidden = !home; }; $$('[name=way]', of).forEach(r => r.addEventListener('change', sync)); sync();
    of.addEventListener('submit', e => { e.preventDefault(); if (!count() || !check(of)) return;
      const a = new Uint8Array(6); crypto.getRandomValues(a); const ref = 'HK-' + [...a].map(b => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[b % 32]).join('');
      const { t, open } = sums(), home = of.elements.way.value === 'home';
      const L = [T.hello, T.ref + ': ' + ref, ''].concat(Object.keys(cart).map(s => '• ' + D.p[s].n + ' × ' + cart[s] + ' — ' + (D.p[s].p ? money(D.p[s].p * cart[s]) : T.ask)), ['', T.total + ': ' + (t ? money(t) + (open ? ' + ' + T.openshort : '') : T.ask), '', T.name + ': ' + v(of, 'name'), T.tel + ': ' + v(of, 'tel'), T.way + ': ' + (home ? T.home : T.pick)], home ? [T.address + ': ' + [v(of, 'street'), v(of, 'town'), v(of, 'wilaya')].join('، ')] : [], v(of, 'note') ? [T.note + ': ' + v(of, 'note')] : []);
      $('#ref').textContent = ref; sent(of, L.join('\n')); });
    $('#done').addEventListener('click', () => { cart = {}; put(); drawCart(); scrollTo(0, 0); });
  }
  $('#fix')?.addEventListener('submit', e => { e.preventDefault(); const f = e.target; if (!check(f)) return; sent(f, [T.fixhello, T.device + ': ' + v(f, 'device'), T.fault + ': ' + v(f, 'fault'), T.name + ': ' + v(f, 'name'), T.tel + ': ' + v(f, 'tel')].join('\n')); });
  $('#stat')?.addEventListener('submit', e => { e.preventDefault(); const f = e.target; if (!check(f)) return; sent(f, [T.stathello, T.device + ': ' + v(f, 'device'), T.name + ': ' + v(f, 'name'), T.tel + ': ' + v(f, 'tel')].join('\n')); });
})();

'use strict';
// Server-side rendering of public pages from templates (views/) + content (draft or published).
const fs = require('fs'), path = require('path');
const { esc } = require('./util');
const H = require('./html');

const ICONS = {
  tiktok: '<path d="M19.6 6.7a4.9 4.9 0 0 1-3-1.6A4.9 4.9 0 0 1 15.4 2h-3.2v13.2a2.7 2.7 0 1 1-2.7-2.7c.3 0 .5 0 .8.1V9.3a6 6 0 1 0 5.1 5.9V8.6a8 8 0 0 0 4.7 1.5V6.9z"/>',
  instagram: '<path d="M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 16.5 4zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm5.2-3.2a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4z"/>',
  facebook: '<path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.77-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12z"/>',
  whatsapp: '<path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.8 0-1.3.7-2 .9-2.3.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.4.6-.3.4c-.1.2-.2.3 0 .6.2.3.8 1.3 1.7 2.1 1.2 1 2.2 1.4 2.5 1.5.3.1.4.1.6-.1l.8-1c.2-.3.4-.2.6-.1l2 .9c.3.1.5.2.5.3.1.2.1.8-.1 1.4z"/>'
};
const NAMES = { tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp' };
const handle = (u, at) => { u = String(u || ''); if (!u) return ''; const p = u.replace(/[?#].*$/, '').split('/').filter(Boolean); const last = (at && u.includes('@') ? u.split('@').pop().replace(/\/$/, '') : p[p.length - 1]) || ''; return last ? '@' + last.replace(/^@/, '') : ''; };

// Single source of truth for contact values -> tokens.
function contactTokens(ct) {
  ct = ct || {};
  const wa = String(ct.whatsapp || '').trim();
  const waLink = !wa ? '' : /^https?:/i.test(wa) ? wa : 'https://wa.me/' + wa.replace(/\D/g, '');
  return {
    'contact.email': ct.email || '', 'contact.email_link': ct.email ? 'mailto:' + ct.email : '',
    'contact.whatsapp': wa, 'contact.whatsapp_link': waLink, 'contact.whatsapp_display': wa ? 'WhatsApp Business' : '',
    'contact.tiktok': ct.tiktok || '', 'contact.tiktok_handle': handle(ct.tiktok, true),
    'contact.instagram': ct.instagram || '', 'contact.instagram_handle': handle(ct.instagram),
    'contact.facebook': ct.facebook || '', 'contact.facebook_handle': handle(ct.facebook)
  };
}
function publicContact(c) {
  const t = contactTokens(c.site && c.site.contact);
  return { email: t['contact.email'], whatsapp: t['contact.whatsapp'], whatsapp_link: t['contact.whatsapp_link'], tiktok: t['contact.tiktok'], instagram: t['contact.instagram'], facebook: t['contact.facebook'], updated_at: ((c._meta || {}).publishedAt) || null };
}
const appBase = a => (a.url_mode === 'root' ? '/' + a.slug + '/' : '/apps/' + a.slug + '/');
const bis = (o, f = 'ar') => { o = o || {}; return o[f] || o[f === 'ar' ? 'en' : 'ar'] || ''; };
const spans = (o, pre = '') => `<span class="ar">${pre}${esc(bis(o, 'ar'))}</span><span class="en">${pre}${esc(bis(o, 'en'))}</span>`;
const DEFAULT_THEME = { bg: '#040818', bg2: '#0a1040', acc: '#7c4dff', acc2: '#3b82f6', gold: '#ffd166', ok: '#47e6a1', txt: '#f3f5ff', mut: '#aab2e0' };
const NOROUTE = /^\/(assets|css|js|dl|uploads|admin|api|preview|favicon\.ico|robots\.txt|sitemap\.xml|site\.webmanifest)(\/|$)/;

function createRenderer({ viewsDir, origin = 'https://whsto.com' }) {
  const T = {}; const registry = {};
  (function load(dir, pre) {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      if (f.isDirectory()) load(path.join(dir, f.name), pre + f.name + '/');
      else if (f.name.endsWith('.html')) { const n = pre + f.name.slice(0, -5); T[n] = fs.readFileSync(path.join(dir, f.name), 'utf8'); for (const s of H.listSlots(T[n], n)) registry[s.key] = s; }
    }
  })(viewsDir, '');

  const visibleApps = (c, preview) => (c.apps || []).filter(a => preview || a.show !== false);
  const sortApps = apps => apps.slice().sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (a.order - b.order));

  function resolve(c, pathname, preview) {
    let p = pathname; const hasSlash = p.endsWith('/'); const norm = hasSlash ? p : p + '/';
    if (/^\/tikboost(\/|$)/i.test(norm)) return { type: 'redirect', to: '/tikboz' + norm.slice('/tikboost'.length) };
    let hit = null;
    if (norm === '/') hit = { type: 'home' };
    else if (norm === '/contact/') hit = { type: 'contact' };
    else if (norm === '/legal/') hit = { type: 'legal' };
    else if ((norm === '/privacy/' || norm === '/terms/') && c.docs[norm.slice(1, -1)]) hit = { type: 'doc', key: norm.slice(1, -1) };
    else for (const a of c.apps || []) {
      if (a.show === false && !preview) continue;
      const b = appBase(a);
      if (norm === b) { hit = { type: 'app', app: a }; break; }
      for (const k of ['privacy', 'terms']) if (norm === b + k + '/' && c.docs[a.id + ':' + k]) { hit = { type: 'doc', key: a.id + ':' + k, app: a }; break; }
      if (hit) break;
      for (const o of a.old_slugs || []) for (const ob of ['/' + o + '/', '/apps/' + o + '/']) if (norm.startsWith(ob)) return { type: 'redirect', to: b + norm.slice(ob.length) };
    }
    if (!hit) return null;
    if (!hasSlash) return { type: 'redirect', to: p + '/' };
    return hit;
  }

  function tokensFor(c, extra) {
    const t = Object.assign(contactTokens(c.site.contact), { 'site.demo_video': c.site.demo_video || '', 'site.demo_poster': c.site.demo_poster || '' }, extra || {});
    return k => t[k];
  }
  function btnHtml(b) {
    const cls = b.placement === 'footer' ? '' : b.primary ? 'btn pri' : 'btn';
    const t = b.mode === 'new' ? ' target="_blank" rel="noopener"' : ''; const ic = b.icon ? esc(b.icon) + ' ' : '';
    return `<a${cls ? ` class="${cls}"` : ''} href="${esc(b.url)}"${t}>${spans(b.label, ic)}</a>`;
  }
  const buttonsFor = (c, scope, placement) => (c.buttons || []).filter(b => b.enabled && b.scope === scope && b.placement === placement).sort((a, b) => a.order - b.order).map(btnHtml).join('');
  function cardHtml(a) {
    const st = a.status && (a.status.ar || a.status.en) ? `<span class="st">${spans(a.status)}</span>` : '';
    const bl = (a.bullets || []).length ? `<ul>${a.bullets.map(b => `<li>${spans(b)}</li>`).join('')}</ul>` : '';
    return `<article class="card c-${esc(a.card_class || 'def')}${a.featured ? ' card-feat' : ''} rv">${st}${a.icon ? `<img class="ic" src="${esc(a.icon)}" alt="${esc(a.name)}" width="62" height="62">` : ''}<h3>${esc(a.name)}</h3>`
      + (a.tagline && (a.tagline.ar || a.tagline.en) ? `<p>${spans(a.tagline)}</p>` : '') + bl
      + `<a class="go" href="${esc(appBase(a))}"><span class="ar" data-k="home.apps.card_go">عرض التفاصيل</span><span class="en" data-k="home.apps.card_go">View details</span> ›</a>`
      + (a.card_image ? `<img class="ph" src="${esc(a.card_image)}" alt="${esc(a.name)}" loading="lazy">` : '') + '</article>';
  }
  function newsHtml(c) {
    return (c.news || []).filter(n => n.published).sort((a, b) => String(b.date).localeCompare(String(a.date))).map(n => `<div class="nw">${n.label ? `<time>${esc(n.label)}</time>` : ''}<h4>${spans(n.title)}</h4>${(n.items || []).length ? `<ul>${n.items.map(i => `<li>${spans(i)}</li>`).join('')}</ul>` : ''}</div>`).join('');
  }
  const socialHtml = ct => ['tiktok', 'instagram', 'facebook', 'whatsapp'].map(k => { const t = contactTokens(ct); const u = k === 'whatsapp' ? t['contact.whatsapp_link'] : t['contact.' + k]; return u ? `<a href="${esc(u)}" target="_blank" rel="noopener" title="${NAMES[k]}" aria-label="${NAMES[k]}"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">${ICONS[k]}</svg></a>` : ''; }).join('');

  function legalLinks(c, preview) {
    const out = [];
    for (const a of sortApps(visibleApps(c, preview))) for (const [k, ar, en, e] of [['privacy', 'سياسة الخصوصية', 'Privacy Policy', '🔒'], ['terms', 'الشروط والأحكام', 'Terms', '📜']]) if (c.docs[a.id + ':' + k]) out.push(`<a class="ct" href="${esc(appBase(a) + k + '/')}"><div class="e">${e}</div><b>${esc(a.name)} — <span class="ar">${ar}</span><span class="en">${en}</span></b></a>`);
    for (const [k, ar, en, e] of [['privacy', 'خصوصية الموقع', 'Website privacy', '🌐'], ['terms', 'شروط الموقع', 'Website terms', '🌐']]) if (c.docs[k]) out.push(`<a class="ct" href="/${k}/"><div class="e">${e}</div><b>WHSTO.com — <span class="ar">${ar}</span><span class="en">${en}</span></b></a>`);
    return out.join('');
  }
  function homeBody(c) {
    const html = T.home; const re = /<!--section:(\w+)-->([\s\S]*?)<!--\/section:\w+-->/g; const parts = {}; let m;
    while ((m = re.exec(html))) parts[m[1]] = m[0];
    const hasNews = (c.news || []).some(n => n.published);
    const order = (c.site.home_sections || []).filter(s => s.visible !== false && parts[s.id] && !(s.id === 'news' && !hasNews));
    const modal = html.slice(html.lastIndexOf('<!--/section:support-->') + '<!--/section:support-->'.length);
    return order.map(s => parts[s.id]).join('\n') + modal;
  }
  function expand(html, c, ctx) {
    const h = name => {
      if (name === 'social') return socialHtml(c.site.contact);
      if (name === 'stats') return (c.site.stats || []).map(s => `<div><b>${esc(s.n)}</b><span class="ar">${esc(s.ar || s.en)}</span><span class="en">${esc(s.en || s.ar)}</span></div>`).join('');
      if (name === 'apps') return sortApps(visibleApps(c, ctx.preview)).map(cardHtml).join('');
      if (name === 'news') return newsHtml(c);
      if (name === 'legal.links') return legalLinks(c, ctx.preview);
      if (name.startsWith('btns:')) { let [s, p] = name.slice(5).split('.'); if (s === 'app') { if (!ctx.app) return ''; s = 'app:' + ctx.app.id; } return buttonsFor(c, s, p); }
      const a = ctx.app;
      if (name === 'app.buttons') { if (!a) return ''; let o = ''; if (a.play_url) o += `<a class="btn pri" href="${esc(a.play_url)}" target="_blank" rel="noopener" data-store="play">▶ Google Play</a>`; if (a.apk_url && a.show_download !== false) o += `<a class="btn pri" href="/dl/${esc(a.slug)}" data-store="apk">⬇ APK</a>`; return o + buttonsFor(c, 'app:' + a.id, 'hero'); }
      if (name === 'app.features') return a && (a.features || []).length ? T['app-features'] : '';
      if (name === 'app.features.items') return (a.features || []).map(f => `<div class="it rv">${f.icon ? `<div style="font-size:26px">${esc(f.icon)}</div>` : ''}<b>${spans(f.title)}</b>${f.desc && (f.desc.ar || f.desc.en) ? `<span>${spans(f.desc)}</span>` : ''}</div>`).join('');
      if (name === 'app.shots') return a && (a.screenshots || []).length ? T['app-shots'] : '';
      if (name === 'app.shots.items') return a.screenshots.map((s, i) => `<img src="${esc(s)}" alt="${esc(a.name)} ${i + 1}" loading="lazy">`).join('');
      if (name === 'app.video') return a && a.video ? T['app-video'] : '';
      if (name === 'app.legal') return a && (c.docs[a.id + ':privacy'] || c.docs[a.id + ':terms']) ? T['app-legal'] : '';
      if (name === 'doc.body_ar') return ctx.doc ? ctx.doc.body.ar : '';
      if (name === 'doc.body_en') return ctx.doc ? ctx.doc.body.en : '';
      return '';
    };
    let guard = 0;
    while (/<!--@[\w.:-]+-->/.test(html) && guard++ < 6) html = html.replace(/<!--@([\w.:-]+)-->/g, (x, n) => h(n));
    return html;
  }
  function pipeline(html, c, ctx, tokExtra) {
    html = expand(html, c, ctx);
    html = html.replace(/\sdata-nav="(\w+)"/g, (x, n) => (n === ctx.nav ? ' class="on"' : ''));
    const slots = c.slots || {};
    html = H.applySlots(html, (key, kind, lang) => {
      const v = slots[key]; if (v === undefined || v === null) return undefined;
      if (kind === 'text' || kind === 'html') { const t = typeof v === 'object' ? v[lang] : undefined; return typeof t === 'string' ? t : undefined; }
      return typeof v === 'string' ? v : undefined;
    });
    const tok = tokensFor(c, tokExtra);
    html = H.applyIf(html, k => { const v = tok(k); return v != null && String(v) !== ''; });
    html = H.applyTokens(html, tok);
    return html.replace(/<a href=""[^>]*><\/a>/g, '');
  }
  const absUrl = u => (/^https?:/i.test(u) ? u : origin + u);
  function head(c, m) {
    const th = Object.assign({}, DEFAULT_THEME, c.site.theme || {});
    const css = ':root{' + Object.entries(th).map(([k, v]) => `--${k}:${v}`).join(';') + '}';
    const ti = m.title || { ar: 'WHSTO', en: 'WHSTO' }, de = m.description || { ar: '', en: '' };
    return `<!doctype html>\n<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title data-ar="${esc(bis(ti, 'ar'))}" data-en="${esc(bis(ti, 'en'))}">${esc(bis(ti, 'ar'))}</title>
<meta name="description" content="${esc(bis(de, 'ar'))}"><meta name="theme-color" content="${esc(th.bg)}">
<link rel="canonical" href="${esc(origin + m.path)}">
<meta property="og:title" content="${esc(bis(ti, 'en'))}"><meta property="og:description" content="${esc(bis(de, 'en'))}"><meta property="og:image" content="${esc(absUrl(m.image || '/assets/img/og-image.jpg'))}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(origin + m.path)}">
<meta name="twitter:card" content="summary_large_image">${m.noindex ? '<meta name="robots" content="noindex">' : ''}
<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" href="/assets/img/favicon-192.png"><link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest">
<link rel="stylesheet" href="/css/style.css"><style id="theme">${css}</style></head>`;
  }
  function banners(c) {
    const today = new Date().toISOString().slice(0, 10);
    return (c.banners || []).filter(b => b.enabled && (!b.from || b.from <= today) && (!b.to || b.to >= today)).map(b => { const inner = spans(b.text); return `<div class="bnr bnr-${esc(b.style || 'info')}">${b.url ? `<a href="${esc(b.url)}">${inner}</a>` : inner}</div>`; }).join('');
  }
  const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

  // Returns {status, html}
  function render(c, hit, { preview = false } = {}) {
    let name = 'home', ctx = { preview, nav: 'apps' }, meta = {}, body, status = 200, extra = {}, jsonld = '';
    const ct = c.site.contact || {}; const same = [ct.tiktok, ct.instagram, ct.facebook].filter(Boolean);
    switch (hit.type) {
      case 'home': ctx.nav = 'home'; body = homeBody(c); meta = Object.assign({ path: '/' }, c.meta.home);
        jsonld = ld({ '@context': 'https://schema.org', '@type': 'Organization', name: 'WHSTO', url: origin + '/', logo: origin + '/assets/img/whsto-mark.png', sameAs: same, ...(ct.email ? { email: ct.email } : {}) }); break;
      case 'contact': ctx.nav = 'contact'; body = T.contact; meta = Object.assign({ path: '/contact/' }, c.meta.contact); break;
      case 'legal': ctx.nav = ''; body = T.legal; meta = Object.assign({ path: '/legal/' }, c.meta.legal); break;
      case 'doc': {
        const d = c.docs[hit.key]; ctx.doc = d; ctx.nav = hit.app ? 'apps' : ''; body = T.doc;
        extra = { 'doc.title_ar': bis(d.title, 'ar'), 'doc.title_en': bis(d.title, 'en'), 'doc.updated_ar': bis(d.updated, 'ar'), 'doc.updated_en': bis(d.updated, 'en'), 'doc.note_ar': bis(d.note, 'ar'), 'doc.note_en': bis(d.note, 'en') };
        const p = (hit.app ? appBase(hit.app) : '/') + (hit.key.split(':').pop()) + '/';
        meta = { path: p, title: (d.seo && (d.seo.title.ar || d.seo.title.en)) ? d.seo.title : { ar: bis(d.title, 'ar') + ' | WHSTO', en: bis(d.title, 'en') + ' | WHSTO' }, description: (d.seo && (d.seo.description.ar || d.seo.description.en)) ? d.seo.description : { ar: bis(d.title, 'ar'), en: bis(d.title, 'en') } }; break;
      }
      case 'app': {
        const a = hit.app; ctx.app = a; body = T.app;
        const desc = a.seo && (a.seo.description.ar || a.seo.description.en) ? a.seo.description : { ar: a.tagline.ar || a.description.ar, en: a.tagline.en || a.description.en };
        extra = { 'app.name': a.name, 'app.icon': a.icon, 'app.pv': a.poster || a.icon, 'app.pv_style': a.poster ? 'max-height:620px' : 'width:240px;border-radius:50px', 'app.status_ar': a.status.ar || a.status.en, 'app.status_en': a.status.en || a.status.ar, 'app.sub_ar': a.sub.ar || a.sub.en, 'app.sub_en': a.sub.en || a.sub.ar, 'app.desc_ar': a.description.ar || a.description.en, 'app.desc_en': a.description.en || a.description.ar, 'app.note_ar': a.note.ar || a.note.en, 'app.note_en': a.note.en || a.note.ar, 'app.video': a.video, 'app.video_poster': a.video_poster, 'app.privacy_path': c.docs[a.id + ':privacy'] ? appBase(a) + 'privacy/' : '', 'app.terms_path': c.docs[a.id + ':terms'] ? appBase(a) + 'terms/' : '' };
        meta = { path: appBase(a), image: a.og_image, title: a.seo && (a.seo.title.ar || a.seo.title.en) ? a.seo.title : { ar: a.name + ' | WHSTO', en: a.name + ' | WHSTO' }, description: desc };
        jsonld = ld({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: a.name, operatingSystem: 'Android', applicationCategory: 'MobileApplication', description: bis(desc, 'ar'), url: origin + appBase(a), ...(a.icon ? { image: absUrl(a.icon) } : {}), ...(a.version ? { softwareVersion: a.version } : {}), publisher: { '@type': 'Organization', name: 'WHSTO', url: origin + '/' } }); break;
      }
      default: status = 404; ctx.nav = ''; body = T['404']; meta = { path: '/404.html', title: { ar: 'الصفحة غير موجودة | WHSTO', en: 'Page not found | WHSTO' }, description: { ar: '', en: '' }, noindex: true };
    }
    meta.noindex = preview || meta.noindex;
    const page = head(c, meta) + '<body id="top">' + (preview ? '<div class="pvbar">معاينة المسودة — غير منشورة · Draft preview</div>' : '') + banners(c) + T['partials/header'] + body + T['partials/footer']
      + '<script src="/js/main.js"></script>' + (preview ? '' : '<script src="/js/track.js" defer></script>') + '</body></html>';
    let html = pipeline(page, c, ctx, extra);
    if (jsonld) html = html.replace('</head>', jsonld + '</head>');
    if (preview) html = html.replace(/(href=")(\/[^"]*)"/g, (x, a, u) => (u.startsWith('//') || NOROUTE.test(u) ? x : `${a}/preview${u}"`));
    return { status, html };
  }
  function sitemap(c) {
    const day = new Date(((c._meta || {}).publishedAt) || Date.now()).toISOString().slice(0, 10);
    const urls = ['/', '/contact/', '/legal/']; for (const k of ['privacy', 'terms']) if (c.docs[k]) urls.push('/' + k + '/');
    for (const a of sortApps(visibleApps(c, false))) { urls.push(appBase(a)); for (const k of ['privacy', 'terms']) if (c.docs[a.id + ':' + k]) urls.push(appBase(a) + k + '/'); }
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map(u => `  <url><loc>${esc(origin + u)}</loc><lastmod>${day}</lastmod></url>`).join('\n') + '\n</urlset>\n';
  }
  return { registry, resolve, render, sitemap, templates: T, appBase };
}
module.exports = { createRenderer, contactTokens, publicContact, appBase, DEFAULT_THEME };

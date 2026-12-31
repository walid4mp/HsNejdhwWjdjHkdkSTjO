'use strict';
/**
 * Server-side rendering of the public portal (draft or published content) in three languages.
 *   Arabic (RTL)  : /            /apps/   /about/ …      (default — the historical URLs keep working)
 *   English (LTR) : /en/         /en/apps/ …
 *   French (LTR)  : /fr/         /fr/apps/ …
 * Each URL is a complete page in ONE language (no mixed-language DOM), with canonical + hreflang alternates.
 * The same renderer feeds the Node server and the static exporter (GitHub Pages).
 */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { esc } = require('./util');
const H = require('./html');
const { STRINGS, LANGS, LANG_META, pick } = require('./site-i18n');

const PUBLIC = path.join(__dirname, '..', 'public');
const DEFAULT_THEME = { bg: '#090b16', bg2: '#121636', acc: '#7029d9', acc2: '#167bfa', gold: '#d9ac45', ok: '#3ddc97', txt: '#f4f6ff', mut: '#a9b0d6' };
const PALETTES = { tik: ['#ff2d6f', '#19d3ff'], soc: ['#4f7dff', '#c34dff'], kwn: ['#d9ac45', '#d97706'], sw: ['#1fae5b', '#e0313b'], wr: ['#d6b25e', '#8a6428'], wdn: ['#0f6b50', '#d9b563'], def: ['#7029d9', '#167bfa'] };
const NOROUTE = /^\/(assets|css|js|dl|uploads|admin|api|preview|favicon\.ico|robots\.txt|sitemap\.xml|site\.webmanifest)(\/|$)/;

// ------------------------------------------------------------------ icons (inline, decorative)
const svg = (d, s = 20, extra = '') => `<svg class="ico" viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true" focusable="false"${extra}>${d}</svg>`;
const ICONS = {
  tiktok: '<path fill="currentColor" d="M19.6 6.7a4.9 4.9 0 0 1-3-1.6A4.9 4.9 0 0 1 15.4 2h-3.2v13.2a2.7 2.7 0 1 1-2.7-2.7c.3 0 .5 0 .8.1V9.3a6 6 0 1 0 5.1 5.9V8.6a8 8 0 0 0 4.7 1.5V6.9z"/>',
  instagram: '<path fill="currentColor" d="M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 16.5 4zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm5.2-3.2a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4z"/>',
  facebook: '<path fill="currentColor" d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.77-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12z"/>',
  whatsapp: '<path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.8 0-1.3.7-2 .9-2.3.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.4.6-.3.4c-.1.2-.2.3 0 .6.2.3.8 1.3 1.7 2.1 1.2 1 2.2 1.4 2.5 1.5.3.1.4.1.6-.1l.8-1c.2-.3.4-.2.6-.1l2 .9c.3.1.5.2.5.3.1.2.1.8-.1 1.4z"/>',
  mail: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5zM3.5 6l8.5 7 8.5-7"/>',
  arrow: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M5 12h14M13 6l6 6-6 6"/>',
  android: '<path fill="currentColor" d="M17.6 9.48l1.84-3.18a.4.4 0 0 0-.69-.4l-1.87 3.23a11.4 11.4 0 0 0-9.76 0L5.25 5.9a.4.4 0 0 0-.69.4L6.4 9.48A10.8 10.8 0 0 0 1 18h22a10.8 10.8 0 0 0-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z"/>',
  ios: '<path fill="currentColor" d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.8 1.3 10.3.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.7-1-2.7-4.2zM13.9 5c.7-.8 1.2-2 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4z"/>',
  web: '<path fill="none" stroke="currentColor" stroke-width="1.8" d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-9 9h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z"/>',
  play: '<path fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/>',
  download: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 4v11m-5-5 5 5 5-5M5 20h14"/>',
  spark: '<path fill="currentColor" d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9z"/>',
  shield: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M12 3l8 3v6c0 4.6-3.4 8.3-8 9-4.6-.7-8-4.4-8-9V6z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M8.5 12l2.5 2.5 4.5-5"/>',
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M10.5 18.5h3"/>',
  pen: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10zM14 7l3 3"/>',
  cloud: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M7 18h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.2 4.5 4.5 0 0 0 7 18z"/>',
  globe: '<path fill="none" stroke="currentColor" stroke-width="1.8" d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-9 9h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z"/>',
  chat: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M4 5h16v11H9l-5 4z"/>',
  search: '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M16 16l4 4"/>'
};
const SOCIAL_NAMES = { tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp' };
const PLATFORM_LABEL = { android: { ar: 'أندرويد', en: 'Android', fr: 'Android' }, ios: { ar: 'iOS', en: 'iOS', fr: 'iOS' }, web: { ar: 'الويب', en: 'Web', fr: 'Web' } };

// ------------------------------------------------------------------ contact tokens (single source of truth)
const handle = (u, at) => { u = String(u || ''); if (!u) return ''; const p = u.replace(/[?#].*$/, '').split('/').filter(Boolean); const last = (at && u.includes('@') ? u.split('@').pop().replace(/\/$/, '') : p[p.length - 1]) || ''; return last ? '@' + last.replace(/^@/, '') : ''; };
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
const palette = a => { const p = PALETTES[a.card_class] || PALETTES.def; const t = a.theme || {}; return [t.c1 || p[0], t.c2 || p[1]]; };
const hasTxt = o => !!(o && (o.ar || o.en || o.fr));
const today = () => new Date().toISOString().slice(0, 10);
const fileHash = rel => { try { return crypto.createHash('sha256').update(fs.readFileSync(path.join(PUBLIC, rel))).digest('hex').slice(0, 10); } catch (e) { return '0'; } };

/** Legal pages an app may have; Google Play asks for a public account-deletion page. */
const APP_DOCS = ['privacy', 'terms', 'delete-account', 'support'];
/** Apps whose pages have a look of their own (class of <html>, styled in style.css). */
const SKINS = { wdn: { bg: '#062a20' } };
function createRenderer({ origin = 'https://whsto.com' } = {}) {
  // Admin "texts": every interface string is an editable slot.
  const registry = {};
  for (const [key, def] of Object.entries(STRINGS)) registry[key] = { key, kind: 'text', page: key.split('.')[0], def };
  const V = {}; const ver = rel => (V[rel] = V[rel] || fileHash(rel));

  const visibleApps = (c, preview) => (c.apps || []).filter(a => preview || a.show !== false);
  const sortApps = apps => apps.slice().sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (a.order - b.order));
  const visibleNews = (c, preview) => (c.news || []).filter(n => n.published && (preview || !n.date || n.date <= today())).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const newsSlug = n => n.slug || n.id;

  // ---------------------------------------------------------------- routing
  function resolve(c, pathname, preview) {
    let lang = 'ar', rest = pathname;
    const lm = /^\/(ar|en|fr)(\/.*)?$/.exec(pathname);
    if (lm) {
      if (lm[1] === 'ar') return { type: 'redirect', to: lm[2] || '/' };
      lang = lm[1]; rest = lm[2] || '/';
      if (!lm[2]) return { type: 'redirect', to: '/' + lang + '/' };
    }
    const P = LANG_META[lang].prefix;
    const hasSlash = rest.endsWith('/'); const norm = hasSlash ? rest : rest + '/';
    if (/^\/tikboost(\/|$)/i.test(norm)) return { type: 'redirect', to: P + '/tikboz' + norm.slice('/tikboost'.length) };
    let hit = null;
    const simple = { '/': 'home', '/apps/': 'apps', '/about/': 'about', '/news/': 'news', '/services/': 'services', '/support/': 'support', '/contact/': 'contact', '/legal/': 'legal' };
    if (simple[norm]) hit = { type: simple[norm] };
    else if ((norm === '/privacy/' || norm === '/terms/') && c.docs[norm.slice(1, -1)]) hit = { type: 'doc', key: norm.slice(1, -1) };
    else if (/^\/news\/[a-z0-9-]+\/$/.test(norm)) { const s = norm.split('/')[2]; const n = visibleNews(c, preview).find(x => newsSlug(x) === s); if (n) hit = { type: 'article', item: n }; }
    else for (const a of c.apps || []) {
      if (a.show === false && !preview) continue;
      const b = appBase(a);
      if (norm === b) { hit = { type: 'app', app: a }; break; }
      for (const k of APP_DOCS) if (norm === b + k + '/' && c.docs[a.id + ':' + k]) { hit = { type: 'doc', key: a.id + ':' + k, app: a }; break; }
      if (hit) break;
      for (const o of a.old_slugs || []) for (const ob of ['/' + o + '/', '/apps/' + o + '/']) if (norm.startsWith(ob)) return { type: 'redirect', to: P + b + norm.slice(ob.length) };
    }
    if (!hit) return null;
    if (!hasSlash) return { type: 'redirect', to: P + rest + '/' };
    hit.lang = lang; hit.path = norm;
    return hit;
  }

  // ---------------------------------------------------------------- per-request context
  function ctx(c, lang, preview, opts) {
    const P = LANG_META[lang].prefix, slots = c.slots || {};
    const tok = contactTokens(c.site.contact);
    const x = { c, lang, P, preview, opts, dir: LANG_META[lang].dir, tok };
    x.t = (key) => { const o = slots[key]; const v = o && typeof o === 'object' && typeof o[lang] === 'string' && o[lang] ? o[lang] : (STRINGS[key] ? (STRINGS[key][lang] || STRINGS[key].en) : key); return esc(v); };
    // content text in the page language; a fallback to another language is marked with its own lang attribute (screen readers, hyphenation)
    x.L = (o) => { const r = pick(o, lang); if (!r.v) return ''; return r.l === lang ? esc(r.v) : `<span lang="${r.l}" dir="${LANG_META[r.l].dir}">${esc(r.v)}</span>`; };
    x.Lt = (o) => pick(o, lang).v;
    x.href = (p) => (/^\//.test(p) && !/^\/\//.test(p) && !NOROUTE.test(p) ? P + p : p);
    return x;
  }
  const altHref = (lang, p) => LANG_META[lang].prefix + p;

  // ---------------------------------------------------------------- shared fragments
  const socialLinks = (x, cls = 'soc', id = '') => {
    const t = x.tok; const out = [];
    for (const k of ['tiktok', 'instagram', 'facebook', 'whatsapp']) { const u = k === 'whatsapp' ? t['contact.whatsapp_link'] : t['contact.' + k]; if (u) out.push(`<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="${SOCIAL_NAMES[k]} ${x.t('global.new_tab')}">${svg(ICONS[k], 18)}</a>`); }
    return out.length ? `<div class="${cls}"${id ? ` id="${id}"` : ''}>${out.join('')}</div>` : '';
  };
  const statusOf = (x, a) => {
    const avail = !!(a.play_url || (a.apk_url && a.show_download !== false));
    const label = hasTxt(a.status) ? x.L(a.status) : x.t(avail ? 'global.status.available' : 'global.status.soon');
    return { label, live: avail || /\d/.test(a.status && (a.status.en || a.status.ar) || '') };
  };
  const chip = (x, a) => { const s = statusOf(x, a); return `<span class="chip ${s.live ? 'chip-live' : 'chip-soon'}"><i aria-hidden="true"></i>${s.label}</span>`; };
  const styleVars = a => { const [c1, c2] = palette(a); return `--c1:${esc(c1)};--c2:${esc(c2)}`; };
  function btn(x, b) {
    const cls = b.primary ? 'btn btn-pri' : 'btn btn-ghost';
    const url = H.applyTokens(b.url, k => x.tok[k]); if (!url) return '';
    const ext = /^https?:/i.test(url); const t = b.mode === 'new' || ext ? ' target="_blank" rel="noopener"' : '';
    return `<a class="${cls}" href="${esc(x.href(url))}"${t}>${b.icon ? esc(b.icon) + ' ' : ''}${x.L(b.label)}</a>`;
  }
  const footerButtons = x => (x.c.buttons || []).filter(b => b.enabled && b.scope === 'global' && b.placement === 'footer').sort((a, b) => a.order - b.order).map(b => btn(x, b).replace(/^<a class="[^"]*"/, '<a')).filter(Boolean).map(h => `<li>${h}</li>`);
  const buttonsFor = (x, scope, placement) => (x.c.buttons || []).filter(b => b.enabled && b.scope === scope && b.placement === placement).sort((a, b) => a.order - b.order).map(b => btn(x, b)).join('');
  function storeButtons(x, a) {
    let o = '';
    const web = (a.platforms || []).join() === 'web';   // a web-only app: the address is the app itself, not a page about it
    if (a.play_url) o += `<a class="btn btn-pri" href="${esc(a.play_url)}" target="_blank" rel="noopener" data-store="play" data-app="${esc(a.id)}">${svg(ICONS.play, 18)} Google Play</a>`;
    if (a.apk_url && a.show_download !== false) o += `<a class="btn btn-pri" href="/dl/${esc(a.slug)}" data-store="apk" data-app="${esc(a.id)}">${svg(ICONS.download, 18)} ${x.t('apps.download')} APK</a>`;
    if (a.website_url) o += `<a class="btn ${web ? 'btn-pri' : 'btn-ghost'}" href="${esc(a.website_url)}" target="_blank" rel="noopener" data-app="${esc(a.id)}">${svg(ICONS.web, 18)} ${x.t(web ? 'apps.open_web' : 'apps.website')}</a>`;
    return o;
  }
  function facts(x, a) {
    const rows = [];
    if (hasTxt(a.category)) rows.push([x.t('apps.category'), x.L(a.category)]);
    if ((a.platforms || []).length) rows.push([x.t('apps.platforms'), a.platforms.map(p => `<span class="plat">${svg(ICONS[p] || ICONS.web, 16)}${esc(PLATFORM_LABEL[p] ? PLATFORM_LABEL[p][x.lang] : p)}</span>`).join(' ')]);
    rows.push([x.t('apps.status'), chip(x, a)]);
    if (a.version) rows.push([x.t('apps.version'), esc(a.version)]);
    return `<dl class="facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  }

  const hakoHref = lang => '/hako-phone/' + (lang === 'ar' ? '' : lang + '/');
  function header(x, active, alts) {
    const nav = [['home', '/'], ['apps', '/apps/'], ['about', '/about/'], ['news', '/news/'], ['services', '/services/'], ['support', '/support/'], ['contact', '/contact/']];
    const items = nav.map(([k, p]) => `<li><a href="${x.P + p}"${k === active ? ' aria-current="page"' : ''}>${x.t('global.nav.' + k)}</a></li>`).join('');
    const sw = LANGS.map(l => `<a href="${esc(alts[l])}" hreflang="${l}" lang="${l}" data-lang="${l}"${l === x.lang ? ' aria-current="true"' : ''} title="${esc(LANG_META[l].label)}">${l === 'ar' ? 'ع' : LANG_META[l].short}</a>`).join('');
    return `<a class="skip" href="#main">${x.t('global.skip')}</a>
<header class="hdr" id="hdr"><div class="wrap hdr-in">
<a class="brand" href="${x.P}/"><img src="/assets/img/whsto-mark.svg" alt="" width="46" height="32"><span class="brand-t"><b>WHSTO</b><small>${x.t('global.tagline')}</small></span><span class="sr"> — ${x.t('global.nav.home')}</span></a>
<nav class="nav" aria-label="${x.t('global.nav.label')}"><ul>${items}</ul></nav>
<div class="hdr-act"><nav class="lang-sw" aria-label="${x.t('global.lang.label')}">${sw}</nav>
<a class="btn btn-pri btn-sm hdr-cta" href="${x.P}/apps/" data-portal>${x.t('global.cta.explore')}</a>
<button class="burger" type="button" aria-expanded="false" aria-controls="mnav" aria-label="${x.t('global.menu.open')}" data-close-label="${x.t('global.menu.close')}"><span></span><span></span><span></span></button></div>
</div></header>
<dialog class="mnav" id="mnav" aria-label="${x.t('global.nav.label')}"><div class="mnav-in">
<button class="mnav-x" type="button" aria-label="${x.t('global.menu.close')}">✕</button>
<ul>${items}</ul>
<nav class="lang-sw lg" aria-label="${x.t('global.lang.label')}">${LANGS.map(l => `<a href="${esc(alts[l])}" hreflang="${l}" lang="${l}" data-lang="${l}"${l === x.lang ? ' aria-current="true"' : ''}>${esc(LANG_META[l].label)}</a>`).join('')}</nav>
<a class="btn btn-pri btn-lg" href="${x.P}/apps/" data-portal>${x.t('global.cta.explore')}</a>
${socialLinks(x)}</div></dialog>`;
  }

  function footer(x, alts) {
    const apps = sortApps(visibleApps(x.c, x.preview));
    const col = (title, links) => `<div class="fcol"><h2>${title}</h2><ul>${links.join('')}</ul></div>`;
    const li = (h, label, attrs = '') => `<li><a href="${esc(h)}"${attrs}>${label}</a></li>`;
    const email = x.tok['contact.email'];
    return `<footer class="ftr"><div class="ftr-glow" aria-hidden="true"></div><div class="wrap">
<div class="ftr-top">
<div class="fbrand"><a class="brand" href="${x.P}/"><img src="/assets/img/whsto-mark.svg" alt="" width="46" height="32"><span class="brand-t"><b>WHSTO</b><small>${x.t('global.tagline')}</small></span></a>
<p>${x.t('global.footer.about')}</p><p class="motto">${x.t('global.motto')}</p>
${email ? `<p class="fmail"><span>${x.t('global.footer.email')}</span><a href="mailto:${esc(email)}">${svg(ICONS.mail, 18)}<bdi>${esc(email)}</bdi></a></p>` : ''}
${socialLinks(x, 'soc', 'soc')}</div>
${col(x.t('global.footer.apps'), [li(x.P + '/apps/', x.t('apps.title'))].concat(apps.map(a => li(x.P + appBase(a), esc(a.name)))))}
${col(x.t('global.footer.company'), [li(x.P + '/about/', x.t('global.nav.about')), li(x.P + '/services/', x.t('global.nav.services')), li(x.P + '/news/', x.t('global.nav.news')), li(hakoHref(x.lang), 'HAKO PHONE')])}
${col(x.t('global.footer.help'), [li(x.P + '/support/', x.t('global.nav.support')), li(x.P + '/contact/', x.t('global.nav.contact'))])}
${col(x.t('global.footer.legal'), [x.c.docs.privacy ? li(x.P + '/privacy/', x.t('global.footer.privacy')) : '', x.c.docs.terms ? li(x.P + '/terms/', x.t('global.footer.terms')) : '', li(x.P + '/legal/', x.t('global.footer.policies'))].concat(footerButtons(x)))}
</div>
<div class="ftr-bot"><p>© ${new Date().getFullYear()} WHSTO. ${x.t('global.footer.rights')}</p>
<nav class="lang-sw" aria-label="${x.t('global.lang.label')}">${LANGS.map(l => `<a href="${esc(alts[l])}" hreflang="${l}" lang="${l}" data-lang="${l}"${l === x.lang ? ' aria-current="true"' : ''}>${esc(LANG_META[l].label)}</a>`).join('')}</nav>
<a class="totop" href="#top">${x.t('global.footer.top')} ↑</a></div>
</div></footer>`;
  }

  const kicker = (txt) => `<p class="kicker">${txt}</p>`;
  const pageHero = (x, k, title, lead, extra = '') => `<section class="phero"><div class="phero-bg" aria-hidden="true"><i></i><i></i></div><div class="wrap phero-in rv">${kicker(k)}<h1>${title}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}${extra}</div></section>`;
  const crumbs = (x, items) => `<nav class="crumbs" aria-label="breadcrumb"><ol>${items.map(([h, l], i) => i === items.length - 1 ? `<li aria-current="page">${l}</li>` : `<li><a href="${esc(h)}">${l}</a></li>`).join('')}</ol></nav>`;

  function worldCard(x, a, i) {
    const img = a.card_image || a.poster || a.icon;
    return `<li class="wcard rv" style="${styleVars(a)};--i:${i}"><a href="${x.P + appBase(a)}" data-portal data-app="${esc(a.id)}" data-say="${esc(a.name)}${hasTxt(a.tagline) ? ': ' + x.L(a.tagline) : ''}">
<span class="wcard-bg" aria-hidden="true"></span>
${img ? `<span class="wcard-media"><img src="${esc(img)}" alt="" loading="lazy" decoding="async"></span>` : ''}
<span class="wcard-body">${a.icon ? `<img class="wcard-ic" src="${esc(a.icon)}" alt="" width="52" height="52" loading="lazy">` : ''}
<span class="wcard-top">${chip(x, a)}${hasTxt(a.category) ? `<span class="cat">${x.L(a.category)}</span>` : ''}</span>
<span class="wcard-name">${esc(a.name)}</span>${hasTxt(a.tagline) ? `<span class="wcard-tag">${x.L(a.tagline)}</span>` : ''}
<span class="wcard-go">${x.t('global.more')} ${svg(ICONS.arrow, 18, ' class="flip"')}</span></span></a></li>`;
  }
  function newsCard(x, n) {
    const app = (x.c.apps || []).find(a => a.id === n.app);
    return `<li class="ncard rv"${app ? ` style="${styleVars(app)}"` : ''}><article>
${n.image ? `<img src="${esc(n.image)}" alt="" loading="lazy">` : ''}
<div class="ncard-meta">${n.date ? `<time datetime="${esc(n.date)}">${esc(fmtDate(n.date, x.lang))}</time>` : ''}${n.label ? `<span class="chip">${esc(n.label)}</span>` : ''}</div>
<h3><a href="${x.P}/news/${esc(newsSlug(n))}/">${x.L(n.title)}</a></h3>
${hasTxt(n.summary) ? `<p>${x.L(n.summary)}</p>` : (n.items || []).length ? `<p>${x.L(n.items[0])}</p>` : ''}
<span class="ncard-go" aria-hidden="true">${x.t('global.read')} ${svg(ICONS.arrow, 16, ' class="flip"')}</span></article></li>`;
  }
  const SERVICE_ICONS = ['phone', 'pen', 'cloud', 'globe', 'shield', 'chat'];
  const serviceCards = (x, n = 6) => `<ul class="svc-grid">${SERVICE_ICONS.slice(0, n).map((ic, i) => `<li class="svc rv" style="--i:${i}"><span class="svc-ic">${svg(ICONS[ic], 26)}</span><h3>${x.t('services.' + (i + 1) + '.t')}</h3><p>${x.t('services.' + (i + 1) + '.d')}</p></li>`).join('')}</ul>`;
  function channels(x) {
    const t = x.tok; const out = [];
    const ch = (href, ic, title, sub, ext) => out.push(`<li><a class="chan" href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}><span class="chan-ic">${svg(ICONS[ic], 22)}</span><span><b>${title}</b><small>${esc(sub)}</small></span></a></li>`);
    if (t['contact.email']) ch(t['contact.email_link'], 'mail', x.t('contact.email'), t['contact.email'], false);
    if (t['contact.whatsapp']) ch(t['contact.whatsapp_link'], 'whatsapp', 'WhatsApp', t['contact.whatsapp_display'], true);
    if (t['contact.tiktok']) ch(t['contact.tiktok'], 'tiktok', 'TikTok', t['contact.tiktok_handle'], true);
    if (t['contact.instagram']) ch(t['contact.instagram'], 'instagram', 'Instagram', t['contact.instagram_handle'], true);
    if (t['contact.facebook']) ch(t['contact.facebook'], 'facebook', 'Facebook', t['contact.facebook_handle'], true);
    return out.length ? `<ul class="chans">${out.join('')}</ul>` : '';
  }
  function contactForm(x) {
    const email = x.tok['contact.email'];
    return `<form class="cform" id="cf" novalidate data-mail="${esc(email)}">
<div class="field"><label for="cf-name">${x.t('contact.form.name')} <span class="req">(${x.t('contact.form.required')})</span></label><input id="cf-name" name="name" maxlength="80" required autocomplete="name"></div>
<div class="field"><label for="cf-email">${x.t('contact.form.email')} <span class="req">(${x.t('contact.form.required')})</span></label><input id="cf-email" name="email" type="email" maxlength="120" required autocomplete="email" dir="ltr"></div>
<div class="field"><label for="cf-msg">${x.t('contact.form.message')} <span class="req">(${x.t('contact.form.required')})</span></label><textarea id="cf-msg" name="message" rows="5" maxlength="2000" required></textarea></div>
<div class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
<p class="fnote">${x.t('contact.form.privacy')}</p>
<button class="btn btn-pri btn-lg" type="submit" data-sending="${x.t('contact.form.sending')}">${x.t('contact.form.send')}</button>
<p class="cf-msg" id="cf-out" role="status" aria-live="polite" data-ok="${x.t('contact.form.ok')}" data-err="${x.t('contact.form.err')}" data-offline="${x.t('contact.form.offline')}" data-mailtxt="${x.t('contact.form.mail')}"></p>
</form>`;
  }

  // ---------------------------------------------------------------- pages
  function homeBody(x) {
    const c = x.c, apps = sortApps(visibleApps(c, x.preview)), news = visibleNews(c, x.preview).slice(0, 3);
    const parts = {};
    const ai = apps.find(a => a.id === 'whsto-ai');
    const intro = a => esc(a.name) + (hasTxt(a.tagline) ? ': ' + x.L(a.tagline) : '');
    const orbit = apps.slice(0, 8).map((a, i, arr) => `<li><a class="mcard" href="${x.P + appBase(a)}" style="--k:${i};--n:${arr.length};${styleVars(a)}" data-portal data-app="${esc(a.id)}" data-say="${intro(a)}">${a.icon ? `<img src="${esc(a.icon)}" alt="" width="56" height="56">` : ''}<span>${esc(a.name)}</span></a></li>`).join('');
    // A place for the character. The layout keeps the room free, so it never covers anything (public/js/mascot.js).
    const mascot = (view, act, say, cls) => `<div class="mslot ${cls}" data-mascot="${view}" data-act="${act}"><p class="mbubble" data-say="${say}">${say}</p><button class="mtap" type="button" aria-label="${x.t('home.mascot.tap')}"></button></div>`;
    const hasVid = !!c.site.demo_video;
    parts.hero = `<section class="hero" id="top-hero" aria-labelledby="hero-title">
<div class="hero-bg" aria-hidden="true"><div class="aur a1"></div><div class="aur a2"></div><div class="aur a3"></div><div class="floor"></div><canvas id="fx" width="0" height="0"></canvas><div class="vignette"></div></div>
<div class="wrap hero-in">
<div class="mstage" data-mascot="orbit" data-act="wave" data-assets="/assets/mascot" data-src="/assets/mascot/mascot.js?v=${ver('assets/mascot/mascot.js')}"><p class="mbubble" data-say="${x.t('home.mascot.hello')}">${x.t('home.mascot.hello')}</p><img class="mstill" src="/assets/mascot/wave-still.webp" alt="${x.t('home.mascot.alt')}" width="640" height="720" fetchpriority="high"><button class="mtap" type="button" aria-label="${x.t('home.mascot.tap')}"></button><ul class="morbit" aria-label="${x.t('global.nav.apps')}">${orbit}</ul></div>
<div class="hero-copy"><p class="eyebrow">${x.t('home.hero.eyebrow')}</p>
<h1 id="hero-title" class="mtitle">${x.t('home.hero.title')}</h1>
<p class="tagline" dir="ltr" lang="en">Innovate <i>•</i> Create <i>•</i> Inspire</p>
<p class="motto">${x.t('global.motto')}</p>
<p class="lead">${x.t('home.hero.lead')}</p>
<div class="ctas">${ai && ai.website_url ? `<a class="btn btn-pri btn-lg" href="${esc(ai.website_url)}">${x.t('home.hero.chat')} ${svg(ICONS.arrow, 18, ' class="flip"')}</a>` : ''}<a class="btn ${ai && ai.website_url ? 'btn-ghost' : 'btn-pri'} btn-lg" href="${x.P}/apps/" data-portal>${x.t('home.hero.universe')}</a>${hasVid ? `<button class="btn btn-ghost btn-lg" type="button" data-modal="vid">${svg(ICONS.play, 18)} ${x.t('home.hero.video')}</button>` : ''}${buttonsFor(x, 'home', 'hero')}</div></div>
</div>
<a class="scroll-cue" href="#apps"><span>${x.t('home.hero.scroll')}</span><i aria-hidden="true"></i></a>
</section>
${(c.site.stats || []).length ? `<section class="stats-band" aria-label="WHSTO"><div class="wrap"><ul class="stats">${c.site.stats.map(s => `<li class="rv"><b>${esc(s.n)}</b><span>${x.L(s)}</span></li>`).join('')}</ul></div></section>` : ''}`;
    parts.apps = `<section class="sec" id="apps" aria-labelledby="apps-t"><div class="wrap">
<div class="mrow"><div class="sec-head rv">${kicker(x.t('home.apps.kicker'))}<h2 id="apps-t">${x.t('home.apps.title')}</h2><p>${x.t('home.apps.text')}</p></div>${mascot('full', 'present', x.t('home.mascot.apps'), 'mslot-apps')}</div>
<ul class="worlds" data-mascot-tour>${apps.map((a, i) => worldCard(x, a, i)).join('')}</ul>
<div class="ctas center"><a class="btn btn-ghost btn-lg" href="${x.P}/apps/" data-portal>${x.t('home.apps.all')} ${svg(ICONS.arrow, 18, ' class="flip"')}</a>${buttonsFor(x, 'home', 'apps')}</div></div></section>`;
    // HAKO PHONE shop: standalone pages in /hako-phone/ (built by scripts/build-hako.js). Shown with the apps section.
    parts.apps += `
<section class="sec" id="hako-phone" aria-labelledby="hako-t"><div class="wrap"><div class="cta-band rv">
<div><h2 id="hako-t">${x.t('home.shop.title')}</h2><p>${x.t('home.shop.text')}</p></div>
<div class="ctas"><a class="btn btn-pri btn-lg" href="${hakoHref(x.lang)}">${x.t('home.shop.open')}</a><a class="btn btn-ghost btn-lg" href="${hakoHref(x.lang)}repair/">${x.t('home.shop.repair')}</a></div></div></div></section>`;
    parts.about = `<section class="sec sec-about" id="about" aria-labelledby="about-t"><div class="wrap about-grid">
<div class="about-copy rv">${kicker(x.t('home.about.kicker'))}<h2 id="about-t">${x.t('home.about.title')}</h2><p>${x.t('home.about.text')}</p><a class="btn btn-ghost" href="${x.P}/about/">${x.t('global.more')} ${svg(ICONS.arrow, 18, ' class="flip"')}</a></div>
<ol class="pillars">${[1, 2, 3].map(i => `<li class="pillar rv" style="--i:${i}"><span class="pn" aria-hidden="true">0${i}</span><h3>${x.t('home.pillars.' + i + '.t')}</h3><p>${x.t('home.pillars.' + i + '.d')}</p></li>`).join('')}</ol></div></section>`;
    parts.services = `<section class="sec" id="services" aria-labelledby="svc-t"><div class="wrap">
<div class="sec-head rv">${kicker(x.t('home.services.kicker'))}<h2 id="svc-t">${x.t('home.services.title')}</h2><p>${x.t('services.lead')}</p></div>${serviceCards(x)}
<div class="ctas center"><a class="btn btn-ghost" href="${x.P}/services/">${x.t('global.nav.services')} ${svg(ICONS.arrow, 18, ' class="flip"')}</a></div></div></section>`;
    parts.news = news.length ? `<section class="sec" id="news" aria-labelledby="news-t"><div class="wrap">
<div class="sec-head rv">${kicker(x.t('home.news.kicker'))}<h2 id="news-t">${x.t('home.news.title')}</h2></div>
<ul class="news-grid">${news.map(n => newsCard(x, n)).join('')}</ul><div class="ctas center"><a class="btn btn-ghost" href="${x.P}/news/">${x.t('global.all_news')}</a></div></div></section>` : '';
    parts.support = `<section class="sec" id="support" aria-labelledby="cta-t"><div class="wrap"><div class="mrow">${mascot('bust', 'thumbsUp', x.t('home.mascot.support'), 'mslot-cta')}<div class="cta-band rv">
<div><h2 id="cta-t">${x.t('home.cta.title')}</h2><p>${x.t('home.cta.text')}</p></div>
<div class="ctas"><a class="btn btn-pri btn-lg" href="${x.P}/contact/">${x.t('home.cta.contact')}</a><a class="btn btn-ghost btn-lg" href="${x.P}/support/">${x.t('home.cta.support')}</a>${buttonsFor(x, 'home', 'support')}</div></div></div></div></section>`;
    const order = (c.site.home_sections || [{ id: 'hero' }, { id: 'apps' }, { id: 'about' }, { id: 'services' }, { id: 'news' }, { id: 'support' }]).filter(s => s.visible !== false && parts[s.id] !== undefined);
    const modal = hasVid ? `<dialog class="vmod" id="vid" aria-label="${x.t('home.hero.video')}"><button type="button" class="vmod-x" aria-label="${x.t('global.menu.close')}">✕</button><video controls playsinline preload="none"${c.site.demo_poster ? ` poster="${esc(c.site.demo_poster)}"` : ''}><source src="${esc(c.site.demo_video)}" type="video/mp4"></video></dialog>` : '';
    return order.map(s => parts[s.id]).join('\n') + modal;
  }

  function appsBody(x) {
    const apps = sortApps(visibleApps(x.c, x.preview));
    const tabs = apps.map((a, i) => `<li><a class="uni-tab" id="tab-${esc(a.id)}" href="#w-${esc(a.id)}" data-app="${esc(a.id)}" style="${styleVars(a)}">${a.icon ? `<img src="${esc(a.icon)}" alt="" width="44" height="44">` : ''}<span><b>${esc(a.name)}</b>${hasTxt(a.category) ? `<small>${x.L(a.category)}</small>` : ''}</span></a></li>`).join('');
    const worlds = apps.map(a => {
      const feats = (a.features || []).slice(0, 4);
      const stores = storeButtons(x, a);
      return `<article class="world" id="w-${esc(a.id)}" aria-labelledby="wt-${esc(a.id)}" style="${styleVars(a)}" data-app="${esc(a.id)}">
<div class="world-bg" aria-hidden="true"><i></i><i></i></div>
<div class="world-media">${a.poster || a.card_image ? `<img src="${esc(a.poster || a.card_image)}" alt="${esc(a.name)}" loading="lazy" decoding="async">` : ''}</div>
<div class="world-body">
<div class="world-head">${a.icon ? `<img src="${esc(a.icon)}" alt="" width="72" height="72" loading="lazy">` : ''}<div>${chip(x, a)}<h2 id="wt-${esc(a.id)}">${esc(a.name)}</h2>${hasTxt(a.sub) ? `<p class="sub">${x.L(a.sub)}</p>` : ''}</div></div>
${hasTxt(a.tagline) ? `<p class="tag">${x.L(a.tagline)}</p>` : ''}${hasTxt(a.description) ? `<p>${x.L(a.description)}</p>` : ''}
${feats.length ? `<h3 class="mini">${x.t('apps.features')}</h3><ul class="feat-chips">${feats.map(f => `<li>${f.icon ? `<span aria-hidden="true">${esc(f.icon)}</span> ` : ''}${x.L(f.title)}</li>`).join('')}</ul>` : ''}
${facts(x, a)}
<div class="ctas"><a class="btn btn-pri" href="${x.P + appBase(a)}" data-portal data-app="${esc(a.id)}">${x.t('apps.open')} ${svg(ICONS.arrow, 18, ' class="flip"')}</a>${stores}</div>
${stores ? '' : `<p class="hint">${x.t('apps.no_download')}</p>`}
</div></article>`;
    }).join('');
    return pageHero(x, x.t('apps.kicker'), x.t('apps.title'), x.t('apps.text')) + `<section class="uni" data-uni aria-label="${x.t('apps.title')}"><div class="wrap uni-in">
<nav class="uni-nav" aria-label="${x.t('apps.select')}"><ul>${tabs}</ul></nav><div class="uni-stage">${worlds}</div></div></section>`;
  }

  const faqList = (x, a) => `<div class="faqs">${a.faq.map(f => `<details class="faq"><summary>${x.L(f.q)}</summary><div><p>${x.L(f.a)}</p></div></details>`).join('')}</div>`;
  /** Account deletion form: talks to the app's own API (app.account_api); public/js/delete-account.js runs it. */
  function deleteForm(x, a) {
    const s = k => x.t('del.' + k), mail = x.tok['contact.email'];
    const msgs = ['sending', 'waking', 'badmail', 'consent', 'invalid_credentials', 'already_requested', 'last_super_admin', 'rate_limited', 'invalid_code', 'not_found', 'network', 'done', 'pending', 'code_sent', 'verify', 'st_pending', 'st_processing', 'st_completed', 'st_rejected', 'mail_subject'];
    return `<section class="panel del" id="del" data-api="${esc(a.account_api)}" data-mail="${esc(mail)}" data-lang="${x.lang}"${msgs.map(m => ` data-${m.replace(/_/g, '-')}="${s(m)}"`).join('')}>
<h2 class="mini" id="del-t">${s('title')}</h2><noscript><p class="note">${s('nojs')} <a href="mailto:${esc(mail)}">${esc(mail)}</a></p></noscript>
<form class="cform" id="del-f" novalidate aria-labelledby="del-t">
<div class="field"><label for="del-email">${s('email')}</label><input id="del-email" name="email" type="email" maxlength="254" required autocomplete="email" dir="ltr"></div>
<div class="field"><label for="del-pw">${s('password')}</label><input id="del-pw" name="password" type="password" maxlength="200" autocomplete="current-password" dir="ltr" aria-describedby="del-pwh"><p class="fnote" id="del-pwh">${s('password_hint')}</p></div>
<label class="check"><input type="checkbox" name="confirm" required><span>${s('confirm')}</span></label>
<button class="btn btn-danger btn-lg" type="submit">${s('submit')}</button></form>
<form class="cform" id="del-c" novalidate hidden><div class="field"><label for="del-code">${s('code')}</label><input id="del-code" name="code" maxlength="20" autocomplete="one-time-code" dir="ltr"></div><button class="btn btn-danger btn-lg" type="submit">${s('code_submit')}</button></form>
<p class="cf-msg" id="del-out" role="status" aria-live="polite"></p>
<details class="faq" id="del-s"><summary>${s('track')}</summary><div><form class="cform" id="del-r" novalidate><div class="field"><label for="del-ref">${s('ref')}</label><input id="del-ref" name="ref" maxlength="20" dir="ltr" autocapitalize="characters" autocomplete="off"></div><button class="btn" type="submit">${s('track_btn')}</button><p class="cf-msg" id="del-rout" role="status" aria-live="polite"></p></form></div></details></section>`;
  }
  function appBody(x, a) {
    const c = x.c; const apps = sortApps(visibleApps(c, x.preview)); const i = apps.findIndex(z => z.id === a.id);
    const prev = apps[(i - 1 + apps.length) % apps.length], next = apps[(i + 1) % apps.length];
    const stores = storeButtons(x, a), extra = buttonsFor(x, 'app:' + a.id, 'hero');
    const shots = (a.lang_screenshots || {})[x.lang] || a.screenshots || [];
    const skin = SKINS[a.card_class], visual = a.poster || a.card_image;
    const cap = k => (a.captions && a.captions[k] ? a.captions[k] : null);
    const docs = APP_DOCS.filter(k => c.docs[a.id + ':' + k]);
    let h = `<section class="ahero" style="${styleVars(a)}" data-app="${esc(a.id)}"><div class="ahero-bg" aria-hidden="true"><i></i><i></i><i></i></div><div class="wrap ahero-in">
<div class="ahero-copy">${crumbs(x, [[x.P + '/', x.t('global.nav.home')], [x.P + '/apps/', x.t('global.nav.apps')], ['', esc(a.name)]])}
<div class="ahero-id">${a.icon ? `<img src="${esc(a.icon)}" alt="" width="88" height="88">` : ''}${chip(x, a)}</div>
<h1>${esc(a.name)}</h1>${hasTxt(a.sub) ? `<p class="sub">${x.L(a.sub)}</p>` : ''}${hasTxt(a.tagline) ? `<p class="tag">${x.L(a.tagline)}</p>` : ''}${hasTxt(a.description) ? `<p class="lead">${x.L(a.description)}</p>` : ''}
${stores || extra || skin ? `<div class="ctas">${stores}${!a.play_url && skin ? `<span class="btn btn-soon">${svg(ICONS.play, 18)} ${x.t('apps.play_soon')}</span>` : ''}${extra}</div>` : ''}${stores || skin ? '' : `<p class="hint">${x.t('apps.no_download')}</p>`}
${facts(x, a)}</div>
${skin && shots.length > 1 ? `<div class="ahero-visual duo">${[1, 0].map(k => `<div class="phone"><img src="${esc(shots[k])}" alt="${esc(a.name)}: ${cap(k) ? x.L(cap(k)) : k + 1}" width="540" height="1124"${k ? '' : ' fetchpriority="high"'} decoding="async"></div>`).join('')}</div>` : visual ? `<div class="ahero-visual"><div class="glow" aria-hidden="true"></div><img src="${esc(visual)}" alt="${esc(a.name)}" fetchpriority="high" decoding="async"></div>` : ''}
</div></section>`;
    if ((a.features || []).length) h += `<section class="sec" style="${styleVars(a)}" aria-labelledby="ft-t"><div class="wrap"><div class="sec-head rv"><h2 id="ft-t">${x.t('apps.features')}</h2></div><ul class="feat-grid">${a.features.map((f, k) => `<li class="feat rv" style="--i:${k}">${f.icon ? `<span class="feat-ic" aria-hidden="true">${esc(f.icon)}</span>` : ''}<h3>${x.L(f.title)}</h3>${hasTxt(f.desc) ? `<p>${x.L(f.desc)}</p>` : ''}</li>`).join('')}</ul></div></section>`;
    if (shots.length) h += `<section class="sec" aria-labelledby="sh-t"><div class="wrap"><div class="sec-head rv"><h2 id="sh-t">${x.t('apps.screens')}</h2></div><ul class="shots${a.shots_wide ? ' shots-wide' : ''}" tabindex="0">${shots.map((s, k) => `<li><img src="${esc(s)}" alt="${esc(a.name)} — ${cap(k) ? x.L(cap(k)) : k + 1}"${skin ? ' width="540" height="1124"' : a.shots_wide ? ' width="1280" height="720"' : ''} loading="lazy" decoding="async">${cap(k) ? `<p>${x.L(cap(k))}</p>` : ''}</li>`).join('')}</ul></div></section>`;
    if (a.video) h += `<section class="sec" aria-labelledby="vd-t"><div class="wrap"><div class="sec-head rv"><h2 id="vd-t">${x.t('apps.video')}</h2></div><div class="vid-frame"><video controls playsinline preload="none"${a.video_poster ? ` poster="${esc(a.video_poster)}"` : ''}><source src="${esc(a.video)}" type="video/mp4"></video></div></div></section>`;
    if ((a.trust || []).length) h += `<section class="sec trust" aria-labelledby="tr-t"><div class="wrap trust-in"><div><h2 id="tr-t">${x.t('apps.trust')}</h2>${c.docs[a.id + ':privacy'] ? `<a class="btn" href="${x.P + appBase(a)}privacy/">${x.t('apps.trust.more')}</a>` : ''}</div><ul>${a.trust.map(t => `<li>${svg(ICONS.shield, 22)}<span>${x.L(t)}</span></li>`).join('')}</ul></div></section>`;
    if ((a.faq || []).length) h += `<section class="sec" aria-labelledby="fq-t"><div class="wrap narrow"><div class="sec-head"><h2 id="fq-t">${x.t('support.faq')}</h2></div>${faqList(x, a)}</div></section>`;
    if (docs.length || hasTxt(a.note)) h += `<section class="sec sec-tight"><div class="wrap narrow">${docs.length ? `<h2 class="mini">${x.t('apps.policies')}</h2><ul class="doc-links">${docs.map(k => `<li><a href="${x.P + appBase(a) + k}/">${svg(k === 'support' ? ICONS.chat : k === 'terms' ? ICONS.pen : ICONS.shield, 18)} ${x.L(c.docs[a.id + ':' + k].title)}</a></li>`).join('')}</ul>` : ''}${hasTxt(a.note) ? `<p class="note">${x.L(a.note)}</p>` : ''}
<div class="ctas">${buttonsFor(x, 'app:' + a.id, 'bottom')}</div></div></section>`;
    if (apps.length > 1) h += `<nav class="sec sec-tight" aria-label="${x.t('apps.other')}"><div class="wrap"><div class="pn-nav">
<a class="pn-card" href="${x.P + appBase(prev)}" rel="prev" style="${styleVars(prev)}" data-portal data-app="${esc(prev.id)}"><small>${x.t('apps.prev')}</small><b>${esc(prev.name)}</b></a>
<a class="btn btn-ghost" href="${x.P}/apps/" data-portal>${x.t('apps.back')}</a>
<a class="pn-card" href="${x.P + appBase(next)}" rel="next" style="${styleVars(next)}" data-portal data-app="${esc(next.id)}"><small>${x.t('apps.next')}</small><b>${esc(next.name)}</b></a></div></div></nav>`;
    return h;
  }

  function aboutBody(x) {
    const fields = ['social', 'knowledge', 'civic', 'games', 'growth'];
    return pageHero(x, x.t('about.kicker'), x.t('about.title'), x.t('about.lead')) + `
<section class="sec"><div class="wrap vm-grid">
<article class="vm rv"><span class="vm-ic">${svg(ICONS.spark, 26)}</span><h2>${x.t('about.vision.t')}</h2><p>${x.t('about.vision.d')}</p></article>
<article class="vm rv"><span class="vm-ic">${svg(ICONS.shield, 26)}</span><h2>${x.t('about.mission.t')}</h2><p>${x.t('about.mission.d')}</p></article></div></section>
<section class="sec" aria-labelledby="val-t"><div class="wrap"><div class="sec-head rv"><h2 id="val-t">${x.t('about.values.t')}</h2></div>
<ul class="val-grid">${[1, 2, 3, 4].map(i => `<li class="val rv" style="--i:${i}"><span class="pn" aria-hidden="true">0${i}</span><h3>${x.t('about.value.' + i + '.t')}</h3><p>${x.t('about.value.' + i + '.d')}</p></li>`).join('')}</ul></div></section>
<section class="sec" aria-labelledby="fld-t"><div class="wrap about-grid"><div class="rv"><h2 id="fld-t">${x.t('about.fields.t')}</h2><ul class="fields">${fields.map(f => `<li>${svg(ICONS.spark, 16)} ${x.t('about.field.' + f)}</li>`).join('')}</ul></div>
<div class="brand-card rv"><img src="/assets/img/whsto-icon.svg" alt="WHSTO" width="160" height="160" loading="lazy"><h2>${x.t('about.brand.t')}</h2><p>${x.t('about.brand.d')}</p><ul class="swatches" aria-hidden="true"><li style="--s:#7029D9"></li><li style="--s:#167BFA"></li><li style="--s:#D9AC45"></li><li style="--s:#090B16"></li></ul></div></div></section>
<section class="sec"><div class="wrap"><div class="cta-band rv"><div><h2>${x.t('home.apps.title')}</h2><p>${x.t('home.apps.text')}</p></div><div class="ctas"><a class="btn btn-pri btn-lg" href="${x.P}/apps/" data-portal>${x.t('global.cta.explore')}</a></div></div></div></section>`;
  }
  function servicesBody(x) {
    return pageHero(x, x.t('services.kicker'), x.t('services.title'), x.t('services.lead')) + `<section class="sec"><div class="wrap">${serviceCards(x)}</div></section>
<section class="sec"><div class="wrap about-grid"><div class="rv"><h2>${x.t('services.users.t')}</h2><ul class="fields">${[1, 2, 3].map(i => `<li>${svg(ICONS.shield, 16)} ${x.t('services.users.' + i)}</li>`).join('')}</ul></div>
<div class="cta-band rv col"><div><h2>${x.t('services.partner.t')}</h2><p>${x.t('services.partner.d')}</p></div><div class="ctas"><a class="btn btn-pri btn-lg" href="${x.P}/contact/">${x.t('home.cta.contact')}</a></div></div></div></section>`;
  }
  function newsBody(x) {
    const items = visibleNews(x.c, x.preview);
    return pageHero(x, x.t('news.kicker'), x.t('news.title'), x.t('news.text')) + `<section class="sec"><div class="wrap">${items.length ? `<ul class="news-grid">${items.map(n => newsCard(x, n)).join('')}</ul>` : `<p class="empty">${x.t('news.empty')}</p>`}</div></section>`;
  }
  function articleBody(x, n) {
    const app = (x.c.apps || []).find(a => a.id === n.app);
    return `<article class="article"${app ? ` style="${styleVars(app)}"` : ''}><header class="phero"><div class="phero-bg" aria-hidden="true"><i></i><i></i></div><div class="wrap narrow phero-in">
${crumbs(x, [[x.P + '/', x.t('global.nav.home')], [x.P + '/news/', x.t('global.nav.news')], ['', x.L(n.title)]])}
<div class="ncard-meta">${n.date ? `<time datetime="${esc(n.date)}">${esc(fmtDate(n.date, x.lang))}</time>` : ''}${n.label ? `<span class="chip">${esc(n.label)}</span>` : ''}</div>
<h1>${x.L(n.title)}</h1>${hasTxt(n.summary) ? `<p class="lead">${x.L(n.summary)}</p>` : ''}</div></header>
<div class="wrap narrow prose">${n.image ? `<img class="hero-img" src="${esc(n.image)}" alt="" decoding="async">` : ''}
${(n.items || []).length ? `<ul class="checks">${n.items.map(i => `<li>${x.L(i)}</li>`).join('')}</ul>` : ''}
<div class="ctas">${app ? `<a class="btn btn-pri" href="${x.P + appBase(app)}" data-portal data-app="${esc(app.id)}">${esc(app.name)} ${svg(ICONS.arrow, 18, ' class="flip"')}</a>` : ''}<a class="btn btn-ghost" href="${x.P}/news/">${x.t('news.back')}</a></div></div></article>`;
  }
  function supportBody(x) {
    const q = [1, 2, 3, 4, 5, 6].map(i => {
      let a = x.t('support.a' + i);
      if (i === 2 && x.c.docs['tikboz:privacy']) a += ` <a href="${x.P}/tikboz/privacy/">${x.L(x.c.docs['tikboz:privacy'].title)}</a>`;
      if (i === 4) a += ` <a href="${x.P}/legal/">${x.t('global.footer.policies')}</a>`;
      return `<details class="faq"><summary>${x.t('support.q' + i)}</summary><div><p>${a}</p></div></details>`;
    }).join('');
    return pageHero(x, x.t('support.kicker'), x.t('support.title'), x.t('support.lead'), `<div class="faq-search" hidden><label for="faq-q" class="sr">${x.t('support.search')}</label>${svg(ICONS.search, 20)}<input id="faq-q" type="search" placeholder="${x.t('support.search')}" autocomplete="off"></div>`) + `
<section class="sec"><div class="wrap support-grid"><div><h2 class="mini">${x.t('support.faq')}</h2><div class="faqs" id="faqs">${q}</div><p class="empty" id="faq-none" hidden>${x.t('support.noresult')}</p></div>
<aside><h2 class="mini">${x.t('support.channels')}</h2>${channels(x)}<a class="btn btn-pri" href="${x.P}/contact/">${x.t('contact.form.title')}</a></aside></div></section>`;
  }
  function contactBody(x) {
    return pageHero(x, x.t('contact.kicker'), x.t('contact.title'), x.t('contact.lead')) + `<section class="sec"><div class="wrap contact-grid">
<div>${channels(x)}<div class="ctas">${buttonsFor(x, 'contact', 'main')}</div></div>
<div class="panel"><h2 class="mini">${x.t('contact.form.title')}</h2>${contactForm(x)}</div></div></section>`;
  }
  function legalBody(x) {
    const out = [];
    for (const a of sortApps(visibleApps(x.c, x.preview))) for (const k of APP_DOCS) if (x.c.docs[a.id + ':' + k]) out.push(`<li><a class="doc-card" href="${x.P + appBase(a) + k}/" style="${styleVars(a)}">${a.icon ? `<img src="${esc(a.icon)}" alt="" width="40" height="40" loading="lazy">` : ''}<span><b>${esc(a.name)}</b><small>${x.L(x.c.docs[a.id + ':' + k].title)}</small></span></a></li>`);
    for (const k of ['privacy', 'terms']) if (x.c.docs[k]) out.push(`<li><a class="doc-card" href="${x.P}/${k}/"><img src="/assets/img/whsto-icon.svg" alt="" width="40" height="40" loading="lazy"><span><b>${x.t('legal.site')}</b><small>${x.L(x.c.docs[k].title)}</small></span></a></li>`);
    return pageHero(x, x.t('global.footer.legal'), x.t('legal.title'), x.t('legal.lead')) + `<section class="sec"><div class="wrap"><ul class="doc-grid">${out.join('')}</ul></div></section>`;
  }
  function docBody(x, d, app, kind) {
    const top = app && kind === 'delete-account' && app.account_api ? deleteForm(x, app) : '', end = app && kind === 'support' && (app.faq || []).length ? `<h2>${x.t('support.faq')}</h2>${faqList(x, app)}` : '';
    const r = pick(d.body, x.lang);
    let body = H.applyTokens(r.v || '', k => x.tok[k]);
    body = body.replace(/href=(["'])(\/[^"']*)\1/g, (m, q, u) => `href="${esc(x.href(u.replace(/&amp;/g, '&')))}"`);
    const fallback = r.l !== x.lang ? `<p class="fallback" role="note">${x.t('global.fallback_lang')}</p>` : '';
    const trail = app ? [[x.P + '/', x.t('global.nav.home')], [x.P + '/apps/', x.t('global.nav.apps')], [x.P + appBase(app), esc(app.name)], ['', x.L(d.title)]] : [[x.P + '/', x.t('global.nav.home')], [x.P + '/legal/', x.t('global.footer.legal')], ['', x.L(d.title)]];
    return `<article class="doc"${app ? ` style="${styleVars(app)}"` : ''}><header class="phero"><div class="phero-bg" aria-hidden="true"><i></i><i></i></div><div class="wrap narrow phero-in">${crumbs(x, trail)}<h1>${app ? x.L(d.title).split(esc(app.name)).join(esc(app.name).replace(/ /g, '\u00a0')) : x.L(d.title)}</h1>
${hasTxt(d.updated) ? `<p class="meta">${x.L(d.updated)}</p>` : ''}${hasTxt(d.note) ? `<p class="note">${x.L(d.note)}</p>` : ''}</div></header>
<div class="wrap narrow prose legal"${r.l !== x.lang ? ` lang="${r.l}" dir="${LANG_META[r.l].dir}"` : ''}>${fallback}${top}${body}${end}</div></article>`;
  }
  function notFoundBody(x) {
    return `<section class="nf"><div class="hero-bg" aria-hidden="true"><div class="aur a1"></div><div class="aur a2"></div></div><div class="wrap nf-in"><p class="nf-code" aria-hidden="true">404</p><h1>${x.t('notfound.title')}</h1><p class="lead">${x.t('notfound.text')}</p>
<div class="ctas center"><a class="btn btn-pri btn-lg" href="${x.P}/">${x.t('notfound.home')}</a><a class="btn btn-ghost btn-lg" href="${x.P}/apps/">${x.t('global.cta.explore')}</a></div></div></section>`;
  }

  // ---------------------------------------------------------------- document shell
  const absUrl = u => (/^https?:/i.test(u) ? u : origin + u);
  const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
  const skinOf = a => (SKINS[a.card_class] ? a.card_class : '');
  const faqLd = (x, a) => ({ '@type': 'FAQPage', inLanguage: x.lang, mainEntity: a.faq.map(f => ({ '@type': 'Question', name: x.Lt(f.q), acceptedAnswer: { '@type': 'Answer', text: x.Lt(f.a) } })) });
  function banners(x) {
    const d = today();
    return (x.c.banners || []).filter(b => b.enabled && (!b.from || b.from <= d) && (!b.to || b.to >= d)).map(b => { const inner = x.L(b.text); return `<div class="bnr bnr-${esc(b.style || 'info')}" role="note">${b.url ? `<a href="${esc(x.href(b.url))}">${inner}</a>` : inner}</div>`; }).join('');
  }
  function shell(x, m, body, pageType) {
    const c = x.c, th = Object.assign({}, DEFAULT_THEME, c.site.theme || {});
    const css = ':root{' + Object.entries(th).map(([k, v]) => `--${k}:${v}`).join(';') + '}';
    const title = m.title, desc = m.description || '';
    const alts = {}; for (const l of LANGS) alts[l] = altHref(l, m.path);
    const canon = origin + alts[x.lang];
    const api = x.opts.apiBase === undefined ? 'self' : x.opts.apiBase;
    const csp = x.opts.cspMeta ? `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; media-src 'self' https:; font-src 'self'; connect-src 'self'${api && api !== 'self' ? ' ' + esc(new URL(api).origin) : ''}${m.connect ? ' ' + esc(m.connect) : ''}; object-src 'none'; base-uri 'self'; form-action 'self' mailto:; upgrade-insecure-requests">\n` : '';
    const fonts = x.lang === 'ar' ? '<link rel="preload" href="/assets/fonts/plex-arabic-ar-400.woff2" as="font" type="font/woff2" crossorigin>' : '<link rel="preload" href="/assets/fonts/plex-arabic-latin-400.woff2" as="font" type="font/woff2" crossorigin>';
    const scripts = ['js/main.js'].concat(pageType === 'home' ? ['js/fx.js', 'js/mascot.js'] : []).concat(pageType === 'apps' ? ['js/universe.js'] : []).concat(pageType === 'contact' || pageType === 'support' ? ['js/contact.js'] : []).concat(!x.preview && api ? ['js/track.js'] : []).concat(m.script ? [m.script] : []);
    const image = absUrl(m.image || '/assets/img/og-image.jpg');
    const head = `<!doctype html>
<html lang="${x.lang}" dir="${x.dir}" data-page="${pageType}"${m.skin ? ` data-skin="${m.skin}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
${csp}<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canon)}">
${m.noindex ? '<meta name="robots" content="noindex">\n' : LANGS.map(l => `<link rel="alternate" hreflang="${l}" href="${esc(origin + alts[l])}">`).join('\n') + `\n<link rel="alternate" hreflang="x-default" href="${esc(origin + alts.ar)}">\n`}<meta property="og:site_name" content="WHSTO"><meta property="og:type" content="${m.ogType || 'website'}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(canon)}"><meta property="og:image" content="${esc(image)}"><meta property="og:locale" content="${LANG_META[x.lang].og}">${LANGS.filter(l => l !== x.lang).map(l => `<meta property="og:locale:alternate" content="${LANG_META[l].og}">`).join('')}
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(image)}">
<meta name="theme-color" content="${esc(m.skin ? SKINS[m.skin].bg : th.bg)}"><meta name="color-scheme" content="dark">
<meta name="whsto-api" content="${esc(api)}">
<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/svg+xml" href="/assets/img/whsto-icon.svg"><link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest">
${fonts}
<link rel="stylesheet" href="/css/style.css?v=${ver('css/style.css')}"><style id="theme">${css}</style>
${m.jsonld || ''}${scripts.map(s => `<script src="/${s}?v=${ver(s)}" defer></script>`).join('')}
</head>`;
    return head + `\n<body id="top">\n` + (x.preview ? '<div class="pvbar" role="status">معاينة المسودة — غير منشورة · Draft preview</div>' : '') + banners(x) + header(x, m.nav, alts)
      + `\n<main id="main" tabindex="-1">\n${body}\n</main>\n` + footer(x, alts) + '\n</body></html>\n';
  }

  // Returns {status, html}
  function render(c, hit, opts = {}) {
    const preview = !!opts.preview; const lang = hit.lang || 'ar';
    const x = ctx(c, lang, preview, opts);
    const meta = k => ({ title: x.Lt((c.meta[k] || {}).title) || 'WHSTO', description: x.Lt((c.meta[k] || {}).description) });
    const ct = c.site.contact || {}; const same = [ct.tiktok, ct.instagram, ct.facebook].filter(Boolean);
    const ORG = { '@type': 'Organization', '@id': origin + '/#org', name: 'WHSTO', url: origin + '/', logo: origin + '/assets/img/favicon-512.png', slogan: 'Innovate • Create • Inspire', ...(same.length ? { sameAs: same } : {}), ...(ct.email ? { email: ct.email } : {}) };
    const crumbLd = items => ({ '@type': 'BreadcrumbList', itemListElement: items.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: origin + u })) });
    const graph = (...g) => ld({ '@context': 'https://schema.org', '@graph': g });
    let m, body, status = 200, type = hit.type;
    switch (hit.type) {
      case 'home': m = Object.assign(meta('home'), { nav: 'home', jsonld: graph(ORG, { '@type': 'WebSite', '@id': origin + '/#site', name: 'WHSTO', url: origin + '/', inLanguage: LANGS, publisher: { '@id': origin + '/#org' } }) }); body = homeBody(x); break;
      case 'apps': {
        const apps = sortApps(visibleApps(c, preview));
        m = Object.assign(meta('apps'), { nav: 'apps', jsonld: graph(ORG, { '@type': 'ItemList', name: 'WHSTO App Universe', itemListElement: apps.map((a, i) => ({ '@type': 'ListItem', position: i + 1, name: a.name, url: origin + x.P + appBase(a) })) }) }); body = appsBody(x); break;
      }
      case 'about': m = Object.assign(meta('about'), { nav: 'about', jsonld: graph(ORG, { '@type': 'AboutPage', name: meta('about').title, url: origin + x.P + '/about/', about: { '@id': origin + '/#org' } }) }); body = aboutBody(x); break;
      case 'services': m = Object.assign(meta('services'), { nav: 'services' }); body = servicesBody(x); break;
      case 'news': m = Object.assign(meta('news'), { nav: 'news' }); body = newsBody(x); break;
      case 'support': {
        m = Object.assign(meta('support'), { nav: 'support', jsonld: graph({ '@type': 'FAQPage', mainEntity: [1, 2, 3, 4, 5, 6].map(i => ({ '@type': 'Question', name: H.stripTags(x.t('support.q' + i)), acceptedAnswer: { '@type': 'Answer', text: H.stripTags(x.t('support.a' + i)) } })) }) });
        body = supportBody(x); break;
      }
      case 'contact': m = Object.assign(meta('contact'), { nav: 'contact', jsonld: graph(ORG, { '@type': 'ContactPage', url: origin + x.P + '/contact/' }) }); body = contactBody(x); break;
      case 'legal': m = Object.assign(meta('legal'), { nav: '' }); body = legalBody(x); break;
      case 'article': {
        const n = hit.item; const app = (c.apps || []).find(a => a.id === n.app);
        m = { nav: 'news', title: x.Lt(n.title) + ' | WHSTO', description: x.Lt(n.summary) || x.Lt((n.items || [])[0]), image: n.image || (app && app.og_image) || '', ogType: 'article',
          jsonld: graph({ '@type': 'NewsArticle', headline: x.Lt(n.title), ...(n.date ? { datePublished: n.date } : {}), inLanguage: lang, ...(n.image ? { image: absUrl(n.image) } : {}), author: { '@id': origin + '/#org' }, publisher: ORG, mainEntityOfPage: origin + x.P + '/news/' + newsSlug(n) + '/' }, crumbLd([[x.Lt(STRINGS['global.nav.home']), x.P + '/'], [x.Lt(STRINGS['global.nav.news']), x.P + '/news/'], [x.Lt(n.title), x.P + '/news/' + newsSlug(n) + '/']])) };
        body = articleBody(x, n); break;
      }
      case 'doc': {
        const d = c.docs[hit.key]; const seo = d.seo || {};
        m = { nav: hit.app ? 'apps' : '', title: x.Lt(seo.title) || (x.Lt(d.title) + ' | WHSTO'), description: x.Lt(seo.description) || x.Lt(d.note) || x.Lt(d.title) };
        const kind = hit.app ? hit.key.split(':')[1] : ''; if (hit.app) m.skin = skinOf(hit.app);
        if (hit.app) m.image = hit.app.og_image || undefined;
        if (kind === 'delete-account' && hit.app.account_api) { m.connect = new URL(hit.app.account_api).origin; m.script = 'js/delete-account.js'; }
        if (kind === 'support' && (hit.app.faq || []).length) m.jsonld = graph(faqLd(x, hit.app));
        body = docBody(x, d, hit.app, kind); break;
      }
      case 'app': {
        const a = hit.app; const seo = a.seo || {};
        const desc = x.Lt(seo.description) || x.Lt(a.tagline) || x.Lt(a.description);
        const plat = { android: 'Android', ios: 'iOS', web: 'Web' };
        m = { nav: 'apps', title: x.Lt(seo.title) || (a.name + ' | WHSTO'), description: desc, image: a.og_image, skin: skinOf(a),
          jsonld: graph({ '@type': 'SoftwareApplication', name: a.name, description: desc, url: origin + x.P + appBase(a), applicationCategory: a.card_class === 'wr' ? 'GameApplication' : 'MobileApplication', ...((a.platforms || []).length ? { operatingSystem: a.platforms.map(p => plat[p] || p).join(', ') } : {}), ...(a.icon ? { image: absUrl(a.icon) } : {}), ...(a.version ? { softwareVersion: a.version } : {}), ...(a.play_url ? { installUrl: a.play_url } : {}), publisher: ORG, inLanguage: lang },
            crumbLd([[x.Lt(STRINGS['global.nav.home']), x.P + '/'], [x.Lt(STRINGS['global.nav.apps']), x.P + '/apps/'], [a.name, x.P + appBase(a)]])) };
        body = appBody(x, hit.app); break;
      }
      default: status = 404; type = '404'; m = { nav: '', title: x.Lt(STRINGS['notfound.title']) + ' | WHSTO', description: '', noindex: true }; body = notFoundBody(x);
    }
    m.path = hit.path || '/';
    if (type === '404') m.path = '/';
    m.noindex = preview || m.noindex;
    let html = shell(x, m, body, type);
    if (type === '404') html = html.replace(/<link rel="canonical"[^>]*>\n/, '');
    if (preview) html = html.replace(/(href=")(\/[^"]*)"/g, (s, a, u) => (u.startsWith('//') || NOROUTE.test(u) ? s : `${a}/preview${u}"`));
    return { status, html, connect: m.connect || '' };
  }

  function pagePaths(c) {
    const base = ['/', '/apps/', '/about/', '/news/', '/services/', '/support/', '/contact/', '/legal/'];
    for (const k of ['privacy', 'terms']) if (c.docs[k]) base.push('/' + k + '/');
    for (const n of visibleNews(c, false)) base.push('/news/' + newsSlug(n) + '/');
    for (const a of sortApps(visibleApps(c, false))) { base.push(appBase(a)); for (const k of APP_DOCS) if (c.docs[a.id + ':' + k]) base.push(appBase(a) + k + '/'); }
    return base;
  }
  function sitemap(c) {
    const day = new Date(((c._meta || {}).publishedAt) || Date.now()).toISOString().slice(0, 10);
    const urls = pagePaths(c);
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
      + urls.flatMap(u => LANGS.map(l => `  <url><loc>${esc(origin + altHref(l, u))}</loc><lastmod>${day}</lastmod>${LANGS.map(k => `<xhtml:link rel="alternate" hreflang="${k}" href="${esc(origin + altHref(k, u))}"/>`).join('')}<xhtml:link rel="alternate" hreflang="x-default" href="${esc(origin + u)}"/></url>`)).join('\n') + '\n</urlset>\n';
  }
  const langOf = p => { const m = /^\/(en|fr)(\/|$)/.exec(p || ''); return m ? m[1] : 'ar'; };
  return { registry, resolve, render, sitemap, pagePaths, appBase, langOf, templates: {} };
}

function fmtDate(d, lang) {
  try { return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-DZ' : lang === 'fr' ? 'fr-FR' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z')); } catch (e) { return d; }
}

module.exports = { createRenderer, contactTokens, publicContact, appBase, palette, DEFAULT_THEME, PALETTES };

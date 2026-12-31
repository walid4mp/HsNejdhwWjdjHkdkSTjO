'use strict';
// Content model: validation + normalisation of everything an admin can edit. Every function throws
// ValidationError (HTTP 400) on bad input and returns a clean object otherwise.
const { clip, rid } = require('./util');
const { safeUrl, sanitize } = require('./html');

class ValidationError extends Error { constructor(m) { super(m); this.status = 400; } }
const bad = m => { throw new ValidationError(m); };
// Every translatable field holds the three official languages; French is optional (falls back to English on the site).
const LANGS = ['ar', 'en', 'fr'];
const bi = (v, n = 300) => ({ ar: clip(v && v.ar, n).trim(), en: clip(v && v.en, n).trim(), fr: clip(v && v.fr, n).trim() });
const has = o => !!(o && (o.ar || o.en || o.fr));
const bool = (v, d = false) => (v === undefined ? d : v === true || v === 'true' || v === 1);
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.max(-9999, Math.min(9999, Math.round(n))) : d; };

const RESERVED = new Set('admin ai api assets css js dl uploads preview privacy terms legal contact health apps about news services support en fr ar favicon.ico robots.txt sitemap.xml site.webmanifest tikboost index.html 404'.split(' '));
const CARD_CLASSES = ['tik', 'soc', 'kwn', 'sw', 'wr', 'wdn', 'def'];
const SECTIONS = ['hero', 'apps', 'about', 'services', 'news', 'support'];
const PLATFORMS = ['android', 'ios', 'web'];
const KINDS = ['download', 'try', 'site', 'support', 'details', 'custom'];
const PLACEMENTS = { home: ['hero', 'apps', 'support'], contact: ['main'], global: ['footer'], app: ['hero', 'bottom'] };
const PAGES = ['home', 'apps', 'about', 'news', 'services', 'support', 'contact', 'legal'];

function url(u, label, { allowEmpty = true, https = false } = {}) {
  u = clip(u, 600).trim();
  if (!u) { if (allowEmpty) return ''; bad(label + ': مطلوب'); }
  const s = safeUrl(u); if (s === null || s === '') bad(label + ': رابط غير صالح');
  if (https && !/^https:\/\//i.test(s)) bad(label + ': يجب أن يبدأ بـ https://');
  return s;
}
function media(u, label, exts) {
  u = clip(u, 600).trim(); if (!u) return '';
  if (!/^(\/assets\/|\/uploads\/|https:\/\/)[^\s<>"']+$/i.test(u) || u.includes('..')) bad(label + ': مسار وسائط غير صالح (استخدم رفع الملفات أو رابط https)');
  if (exts && !exts.test(u.split('?')[0])) bad(label + ': نوع الملف غير مدعوم');
  return u;
}
const IMG = /\.(jpe?g|png|webp|gif|svg)$/i, VID = /\.(mp4|webm)$/i, APK = /\.apk$/i;

function normalizeApp(inp, apps, old) {
  if (!inp || typeof inp !== 'object') bad('بيانات التطبيق غير صالحة');
  const slug = clip(inp.slug, 41).trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug)) bad('الرابط (slug): أحرف إنجليزية صغيرة وأرقام وشرطات فقط (2-41)');
  if (RESERVED.has(slug)) bad('الرابط (slug) محجوز');
  for (const o of apps) if (!old || o.id !== old.id) { if (o.slug === slug || (o.old_slugs || []).includes(slug) || o.id === slug) bad('الرابط (slug) مستخدم من تطبيق آخر'); }
  const name = clip(inp.name, 60).trim(); if (!name) bad('اسم التطبيق مطلوب');
  const id = old ? old.id : slug;
  const old_slugs = (old && Array.isArray(old.old_slugs) ? old.old_slugs.slice() : []).filter(s => s !== slug);
  if (old && old.slug !== slug && !old_slugs.includes(old.slug)) old_slugs.push(old.slug);
  const shots = (Array.isArray(inp.screenshots) ? inp.screenshots : []).slice(0, 12).map(s => media(s, 'لقطة الشاشة', IMG)).filter(Boolean);
  const cc = CARD_CLASSES.includes(inp.card_class) ? inp.card_class : 'def';
  const feats = (Array.isArray(inp.features) ? inp.features : []).slice(0, 12).map(f => ({ icon: clip(f && f.icon, 8).trim(), title: bi(f && f.title, 80), desc: bi(f && f.desc, 220) })).filter(f => has(f.title));
  const bullets = (Array.isArray(inp.bullets) ? inp.bullets : []).slice(0, 8).map(b => bi(b, 80)).filter(has);
  // Optional parts of an app page. The admin form does not send them: what is stored stays as it is.
  const keep = k => (inp[k] === undefined && old ? old[k] : inp[k]), extra = {};
  const lang_shots = {}; for (const l of LANGS) { const s = keep('lang_screenshots'); const v = (s && Array.isArray(s[l]) ? s[l] : []).slice(0, 12).map(u => media(u, 'لقطة الشاشة', IMG)).filter(Boolean); if (v.length) lang_shots[l] = v; }
  if (Object.keys(lang_shots).length) extra.lang_screenshots = lang_shots;
  const texts = (k, max, len) => { const v = (Array.isArray(keep(k)) ? keep(k) : []).slice(0, max).map(t => bi(t, len)).filter(has); if (v.length) extra[k] = v; };
  texts('captions', 12, 80); texts('trust', 8, 200);
  const faq = (Array.isArray(keep('faq')) ? keep('faq') : []).slice(0, 20).map(f => ({ q: bi(f && f.q, 160), a: bi(f && f.a, 700) })).filter(f => has(f.q) && has(f.a)); if (faq.length) extra.faq = faq;
  const acc = url(keep('account_api') || '', 'خادم الحسابات', { https: true }); if (acc) extra.account_api = acc.replace(/\/+$/, '');
  if (bool(keep('shots_wide'))) extra.shots_wide = true;
  const cat = typeof inp.category === 'string' ? { ar: inp.category, en: inp.category, fr: inp.category } : inp.category;
  const th = inp.theme || {}; const c1 = HEX.test(th.c1 || '') ? th.c1.toLowerCase() : '', c2 = HEX.test(th.c2 || '') ? th.c2.toLowerCase() : '';
  const platforms = [...new Set((Array.isArray(inp.platforms) ? inp.platforms : []).filter(p => PLATFORMS.includes(p)))];
  const apk = clip(inp.apk_url, 600).trim();
  if (apk && !(/^\/uploads\/[\w.-]+\.apk$/i.test(apk) || /^https:\/\/[^\s<>"']+$/i.test(apk))) bad('رابط APK: ارفع الملف أو استخدم رابط https');
  return {
    id, slug, url_mode: inp.url_mode === 'root' ? 'root' : 'apps', old_slugs, name,
    tagline: bi(inp.tagline, 200), sub: bi(inp.sub, 120), description: bi(inp.description, 1500), bullets,
    category: bi(cat, 40), theme: { c1, c2 }, platforms, website_url: url(inp.website_url, 'الموقع الرسمي', { https: true }), version: clip(inp.version, 20).trim(), status: bi(inp.status, 40),
    icon: media(inp.icon, 'الأيقونة', IMG), poster: media(inp.poster, 'صورة الصفحة', IMG), card_image: media(inp.card_image, 'صورة البطاقة', IMG),
    og_image: media(inp.og_image, 'صورة المشاركة', IMG), screenshots: shots, video: media(inp.video, 'الفيديو', VID), video_poster: media(inp.video_poster, 'غلاف الفيديو', IMG),
    apk_url: apk, play_url: url(inp.play_url, 'رابط Google Play', { https: true }), show_download: bool(inp.show_download, true),
    show: bool(inp.show, true), featured: bool(inp.featured, false), order: num(inp.order, apps.length), card_class: cc,
    features: feats, note: bi(inp.note, 400), seo: { title: bi(inp.seo && inp.seo.title, 120), description: bi(inp.seo && inp.seo.description, 300) }, ...extra
  };
}

function normalizeButton(inp, old) {
  if (!inp || typeof inp !== 'object') bad('زر غير صالح');
  const scope = clip(inp.scope, 60);
  const m = /^(home|contact|global|app):?([a-z0-9-]*)$/.exec(scope); if (!m || (m[1] === 'app') !== !!m[2]) bad('نطاق الزر غير صالح');
  const placement = clip(inp.placement, 20); if (!PLACEMENTS[m[1]].includes(placement)) bad('موضع الزر غير صالح لهذا النطاق');
  const label = bi(inp.label, 40); if (!has(label)) bad('نص الزر مطلوب');
  return {
    id: old ? old.id : 'b-' + rid(4), scope, placement, label, icon: clip(inp.icon, 8).trim(), url: url(inp.url, 'رابط الزر', { allowEmpty: false }),
    mode: inp.mode === 'new' ? 'new' : 'same', enabled: bool(inp.enabled, true), order: num(inp.order, 0), primary: bool(inp.primary, false),
    kind: KINDS.includes(inp.kind) ? inp.kind : 'custom'
  };
}
const date = (d, label) => { d = clip(d, 10); if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) bad(label + ': تاريخ غير صالح'); return d; };
// News: a future `date` with published=true is a scheduled item — the site shows it from that day on.
function normalizeNews(inp, old, list) {
  const title = bi(inp && inp.title, 120); if (!has(title)) bad('عنوان الخبر مطلوب');
  const id = old ? old.id : 'n-' + rid(4);
  let slug = clip(inp.slug, 60).trim().toLowerCase() || (old && old.slug) || '';
  if (!slug) slug = (clip(title.en || inp.label || id, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || id);
  if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(slug)) bad('رابط الخبر (slug): أحرف إنجليزية صغيرة وأرقام وشرطات فقط');
  if ((list || []).some(n => n.id !== id && n.slug === slug)) bad('رابط الخبر مستخدم في خبر آخر');
  return { id, slug, label: clip(inp.label, 40).trim(), date: date(inp.date, 'تاريخ الخبر'), app: clip(inp.app, 41).trim().toLowerCase().replace(/[^a-z0-9-]/g, ''), title, summary: bi(inp.summary, 400), image: media(inp.image, 'صورة الخبر', IMG), items: (Array.isArray(inp.items) ? inp.items : []).slice(0, 12).map(i => bi(i, 300)).filter(has), published: bool(inp.published, true) };
}
function normalizeBanner(inp, old) {
  const text = bi(inp && inp.text, 200); if (!has(text)) bad('نص الشريط مطلوب');
  return { id: old ? old.id : 'bn-' + rid(4), text, url: url(inp.url, 'رابط الشريط'), enabled: bool(inp.enabled, true), from: date(inp.from, 'من'), to: date(inp.to, 'إلى'), style: ['info', 'warn', 'ok'].includes(inp.style) ? inp.style : 'info' };
}
function normalizeDoc(inp) {
  if (!inp || typeof inp !== 'object') bad('وثيقة غير صالحة');
  const title = bi(inp.title, 120); if (!has(title)) bad('عنوان الصفحة مطلوب');
  const body = {}; for (const l of LANGS) body[l] = sanitize(clip(inp.body && inp.body[l], 150000));
  return { title, updated: bi(inp.updated, 60), note: bi(inp.note, 300), body, seo: { title: bi(inp.seo && inp.seo.title, 120), description: bi(inp.seo && inp.seo.description, 300) } };
}
const HEX = /^#[0-9a-fA-F]{6}$/;
function normalizeContact(c) {
  c = c || {};
  const email = clip(c.email, 120).trim(); if (email && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) bad('البريد الإلكتروني غير صالح');
  let wa = clip(c.whatsapp, 200).trim();
  if (wa && !/^https:\/\/(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\/[^\s<>"']+$/i.test(wa) && !/^\+?[\d\s()-]{6,20}$/.test(wa)) bad('واتساب: أدخل رقمًا دوليًا (+33…) أو رابط wa.me');
  const soc = (k, hosts, label) => { const v = clip(c[k], 300).trim(); if (v && !(/^https:\/\/[^\s<>"']+$/i.test(v) && hosts.test(v))) bad(label + ': رابط https صالح مطلوب'); return v; };
  return { email, whatsapp: wa, tiktok: soc('tiktok', /^https:\/\/([\w-]+\.)?tiktok\.com\//i, 'TikTok'), instagram: soc('instagram', /^https:\/\/([\w-]+\.)?instagram\.com\//i, 'Instagram'), facebook: soc('facebook', /^https:\/\/([\w-]+\.)?(facebook|fb)\.com\//i, 'Facebook') };
}
function normalizeSite(inp, cur) {
  const out = Object.assign({}, cur);
  if (inp.contact !== undefined) out.contact = normalizeContact(inp.contact);
  if (inp.theme !== undefined) { const t = {}; for (const k of ['bg', 'bg2', 'acc', 'acc2', 'gold', 'ok', 'txt', 'mut']) { const v = clip(inp.theme && inp.theme[k], 7); if (!HEX.test(v)) bad('لون غير صالح: ' + k); t[k] = v.toLowerCase(); } out.theme = t; }
  if (inp.home_sections !== undefined) {
    const seen = new Set(), arr = [];
    for (const s of Array.isArray(inp.home_sections) ? inp.home_sections : []) { if (!s || !SECTIONS.includes(s.id) || seen.has(s.id)) bad('قسم غير صالح'); seen.add(s.id); arr.push({ id: s.id, visible: bool(s.visible, true) }); }
    for (const id of SECTIONS) if (!seen.has(id)) arr.push({ id, visible: true });
    out.home_sections = arr;
  }
  if (inp.stats !== undefined) out.stats = (Array.isArray(inp.stats) ? inp.stats : []).slice(0, 6).map(s => ({ n: clip(s && s.n, 12).trim(), ar: clip(s && s.ar, 60).trim(), en: clip(s && s.en, 60).trim(), fr: clip(s && s.fr, 60).trim() })).filter(s => s.n);
  if (inp.demo_video !== undefined) out.demo_video = media(inp.demo_video, 'فيديو العرض', VID);
  if (inp.demo_poster !== undefined) out.demo_poster = media(inp.demo_poster, 'غلاف الفيديو', IMG);
  // Public URL of the Portal API (static pages send the anonymous analytics beacon and the contact form there). https only, origin only.
  if (inp.api_url !== undefined) {
    const v = clip(inp.api_url, 200).trim();
    if (!v) out.api_url = '';
    else { let u; try { u = new URL(v); } catch (e) { bad('رابط واجهة الـ API غير صالح'); } if (u.protocol !== 'https:' || u.username || u.password) bad('رابط واجهة الـ API يجب أن يبدأ بـ https://'); out.api_url = u.origin; }
  }
  return out;
}
function normalizeMeta(inp, cur) {
  const out = Object.assign({}, cur);
  for (const p of PAGES) if (inp && inp[p]) out[p] = { title: bi(inp[p].title, 120), description: bi(inp[p].description, 300) };
  return out;
}
// registry: key -> {kind}. value: text -> {ar?,en?}; href/src -> string; html -> {ar?,en?}
function normalizeSlot(key, val, reg) {
  const r = reg[key]; if (!r) bad('حقل غير معروف: ' + key);
  if (val === null) return null;
  if (r.kind === 'href') return url(val, key);
  if (r.kind === 'src') return media(val, key, IMG);
  if (r.kind === 'html') { const o = {}; for (const l of LANGS) o[l] = sanitize(clip(val && val[l], 20000)); return o; }
  const o = {}; for (const l of LANGS) if (val && typeof val[l] === 'string') o[l] = clip(val[l], 1500); else if (val && val[l] === null) { /* revert */ }
  return o;
}
const stable = o => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((a, x) => (a[x] = v[x], a), {}) : v));
module.exports = { LANGS, PLATFORMS, has, ValidationError, bad, bi, bool, num, url, media, IMG, VID, APK, normalizeApp, normalizeButton, normalizeNews, normalizeBanner, normalizeDoc, normalizeSite, normalizeMeta, normalizeContact, normalizeSlot, stable, RESERVED, CARD_CLASSES, SECTIONS, KINDS, PLACEMENTS, PAGES };

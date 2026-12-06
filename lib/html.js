'use strict';
// Minimal HTML tools without cheerio: tokenizer, allow-list sanitiser (rich-text-lite),
// language extractor, and the data-k "slot" substituter used to render editable templates.
const { esc } = require('./util');

const VOID = new Set(['br', 'hr', 'img', 'meta', 'link', 'input', 'source', 'area', 'base', 'col', 'wbr']);

function tokenize(html) {
  const out = []; let i = 0; const n = html.length;
  const tagRe = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>/;
  while (i < n) {
    const lt = html.indexOf('<', i);
    if (lt < 0) { out.push({ t: 'text', v: html.slice(i) }); break; }
    if (lt > i) out.push({ t: 'text', v: html.slice(i, lt) });
    if (html.startsWith('<!--', lt)) {
      const e = html.indexOf('-->', lt + 4); const end = e < 0 ? n : e + 3;
      out.push({ t: 'comment', v: html.slice(lt, end) }); i = end; continue;
    }
    const m = tagRe.exec(html.slice(lt, lt + 4000));
    if (!m) { out.push({ t: 'text', v: '<' }); i = lt + 1; continue; }
    const name = m[2].toLowerCase();
    if (m[1]) out.push({ t: 'close', name, raw: m[0] });
    else out.push({ t: 'open', name, attrs: parseAttrs(m[3]), raw: m[0], self: !!m[4] || VOID.has(name) });
    i = lt + m[0].length;
  }
  return out;
}
function parseAttrs(s) {
  const a = {}; const re = /([^\s"'=<>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g; let m;
  while ((m = re.exec(s))) a[m[1].toLowerCase()] = m[2] != null ? m[2] : m[3] != null ? m[3] : m[4] != null ? m[4] : '';
  return a;
}
const stripTags = h => String(h || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

// ---- URL safety -----------------------------------------------------------
function safeUrl(u) {
  u = String(u == null ? '' : u).trim();
  if (!u) return '';
  if (/^\{\{\s*[\w.]+\s*\}\}$/.test(u)) return u;                 // contact token
  if (/^(https?:\/\/[^\s<>"']+|mailto:[^\s<>"']+|tel:[+\d\s().-]+)$/i.test(u)) return u;
  if (/^\/(?!\/)[^\s<>"']*$/.test(u) || /^#[\w-]*$/.test(u)) return u;
  return null;
}

// ---- sanitiser ----------------------------------------------------------------
const ALLOWED = new Set('h1 h2 h3 h4 p div span b strong i em u ul ol li br hr a blockquote table thead tbody tr th td small code'.split(' '));
const DROP_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'svg', 'math', 'textarea', 'select', 'form']);
const CLASSES = new Set(['ar', 'en', 'note', 'meta', 'toc']);
function sanitize(html, max = 200000) {
  html = String(html || '').slice(0, max);
  const toks = tokenize(html), out = [], stack = []; let skip = 0, skipName = '';
  for (const t of toks) {
    if (skip) { if (t.t === 'open' && t.name === skipName && !t.self) skip++; else if (t.t === 'close' && t.name === skipName) skip--; continue; }
    if (t.t === 'text') { out.push(t.v.replace(/</g, '&lt;').replace(/>/g, '&gt;')); continue; }
    if (t.t === 'comment') continue;
    if (t.t === 'open') {
      if (DROP_CONTENT.has(t.name)) { if (!t.self) { skip = 1; skipName = t.name; } continue; }
      if (!ALLOWED.has(t.name)) continue;
      let at = '';
      const a = t.attrs;
      if (t.name === 'a' && a.href != null) { const h = safeUrl(a.href.replace(/&amp;/g, '&')); if (h) { at += ` href="${esc(h)}"`; if (/^https?:/i.test(h)) at += ' target="_blank" rel="noopener"'; } }
      if (a.id && /^[A-Za-z][\w-]{0,40}$/.test(a.id)) at += ` id="${esc(a.id)}"`;
      if (a.class) { const c = a.class.split(/\s+/).filter(x => CLASSES.has(x)); if (c.length) at += ` class="${c.join(' ')}"`; }
      out.push(`<${t.name}${at}>`);
      if (!VOID.has(t.name)) stack.push(t.name);
      continue;
    }
    if (t.t === 'close') {
      if (!ALLOWED.has(t.name) || VOID.has(t.name)) continue;
      const k = stack.lastIndexOf(t.name); if (k < 0) continue;
      while (stack.length > k) out.push(`</${stack.pop()}>`);
    }
  }
  while (stack.length) out.push(`</${stack.pop()}>`);
  return out.join('');
}

// Keep only one language of a bilingual document (elements with class ar / en).
function extractLang(html, lang) {
  const other = lang === 'ar' ? 'en' : 'ar';
  const toks = tokenize(html), out = []; let skip = 0, skipName = ''; const unwrap = [];
  for (const t of toks) {
    if (skip) { if (t.t === 'open' && t.name === skipName && !t.self) skip++; else if (t.t === 'close' && t.name === skipName) skip--; continue; }
    if (t.t === 'open') {
      const cls = (t.attrs.class || '').split(/\s+/);
      if (cls.includes(other)) { skip = 1; skipName = t.name; continue; }
      if (cls.includes(lang) && (t.name === 'span' || t.name === 'div')) { unwrap.push(t.name); continue; }
      out.push(t.raw); if (!t.self) unwrap.push(null); // placeholder
      continue;
    }
    if (t.t === 'close') {
      // pair closers with the unwrap stack
      let k = unwrap.length - 1; while (k >= 0 && unwrap[k] !== null && unwrap[k] !== t.name) k--;
      if (unwrap.length && unwrap[unwrap.length - 1] !== null && unwrap[unwrap.length - 1] === t.name) { unwrap.pop(); continue; }
      if (unwrap.length) unwrap.pop();
      out.push(t.raw); continue;
    }
    out.push(t.v != null ? t.v : t.raw);
  }
  return out.join('');
}

// ---- element helpers ----------------------------------------------------------
// Find the end index (exclusive) of the element whose open tag ends at `from` (index after '>').
function elementEnd(html, name, from) {
  const re = new RegExp('<(/?)' + name + '(?=[\\s/>])[^>]*>', 'gi'); re.lastIndex = from; let depth = 1, m;
  while ((m = re.exec(html))) { if (m[1]) { depth--; if (!depth) return { inner: m.index, end: re.lastIndex }; } else if (!/\/>$/.test(m[0])) depth++; }
  return null;
}

// ---- slot substituter ---------------------------------------------------------------
// data-k="page.section.key" on an element: its inner text is replaced by text(key, lang) where lang comes from
// class ar / en. data-k-html: inner HTML (sanitised). data-k-href / data-k-src: attribute replaced.
// get(key, kind, lang) returns a string, or undefined to keep the template default.
function applySlots(html, get) {
  let out = '', pos = 0; const re = /<([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*?\sdata-k(?:-[a-z]+)?=(?:"[^"]*"|'[^']*')(?:"[^"]*"|'[^']*'|[^'">])*)>/g; let m;
  while ((m = re.exec(html))) {
    const name = m[1].toLowerCase(); let attrs = m[2]; const start = m.index, openEnd = re.lastIndex;
    const a = parseAttrs(attrs);
    let open = m[0];
    for (const [k, attr] of [['data-k-href', 'href'], ['data-k-src', 'src']]) {
      if (a[k] == null) continue;
      const v = get(a[k], attr);
      if (v === undefined || v === null) continue;
      const rep = ` ${attr}="${esc(v)}"`;
      const ar = new RegExp('\\s' + attr + '=(?:"[^"]*"|\'[^\']*\')', 'i');
      open = ar.test(open) ? open.replace(ar, () => rep) : open.replace(/\s*(\/?)>$/, (x, s) => rep + s + '>');
    }
    let inner = null, endIdx = openEnd;
    if (a['data-k'] != null && !VOID.has(name)) {
      const lang = /\bar\b/.test(a.class || '') ? 'ar' : /\ben\b/.test(a.class || '') ? 'en' : 'ar';
      const v = get(a['data-k'], 'text', lang);
      if (v !== undefined && v !== null) { const e = elementEnd(html, name, openEnd); if (e) { inner = esc(v); endIdx = e.inner; } }
    } else if (a['data-k-html'] != null && !VOID.has(name)) {
      const lang = /\bar\b/.test(a.class || '') ? 'ar' : /\ben\b/.test(a.class || '') ? 'en' : 'ar';
      const v = get(a['data-k-html'], 'html', lang);
      if (v !== undefined && v !== null) { const e = elementEnd(html, name, openEnd); if (e) { inner = sanitize(v); endIdx = e.inner; } }
    }
    out += html.slice(pos, start) + open + (inner !== null ? inner : '');
    pos = inner !== null ? endIdx : openEnd; re.lastIndex = pos;
  }
  return out + html.slice(pos);
}
// data-k-html lives on a different attribute name than the regex expects; widen regex via alias.
const _apply = applySlots;
function applySlotsAll(html, get) { return _apply(html.replace(/\sdata-k-html=/g, ' data-k-html='), get); }

// Remove elements carrying data-if="token" when has(token) is false; strip the attribute otherwise.
function applyIf(html, has) {
  const re = /<([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)\sdata-if="([^"]*)"((?:"[^"]*"|'[^']*'|[^'">])*)>/;
  let guard = 0, m;
  while ((m = re.exec(html)) && guard++ < 5000) {
    const name = m[1].toLowerCase(); const keep = has(m[3]); const from = m.index + m[0].length;
    if (keep) { html = html.slice(0, m.index) + '<' + m[1] + m[2] + m[4] + '>' + html.slice(from); continue; }
    if (VOID.has(name)) { html = html.slice(0, m.index) + html.slice(from); continue; }
    const e = elementEnd(html, name, from);
    html = html.slice(0, m.index) + html.slice(e ? e.end : from);
  }
  return html;
}
function applyTokens(html, tok) {
  return html.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k) => esc(tok(k) == null ? '' : tok(k)));
}

// List slots declared in a template: [{key, kind, def}]
function listSlots(html, page) {
  const out = []; const re = /<([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*?\sdata-k(?:-[a-z]+)?=(?:"[^"]*"|'[^']*')(?:"[^"]*"|'[^']*'|[^'">])*)>/g; let m;
  while ((m = re.exec(html))) {
    const a = parseAttrs(m[2]), name = m[1].toLowerCase(), cls = a.class || '';
    if (a['data-k-href'] != null) out.push({ key: a['data-k-href'], kind: 'href', def: { v: a.href || '' }, page });
    if (a['data-k-src'] != null) out.push({ key: a['data-k-src'], kind: 'src', def: { v: a.src || '' }, page });
    if (a['data-k'] != null || a['data-k-html'] != null) {
      const e = elementEnd(html, name, re.lastIndex); const inner = e ? html.slice(re.lastIndex, e.inner) : '';
      const lang = /\bar\b/.test(cls) ? 'ar' : /\ben\b/.test(cls) ? 'en' : 'ar';
      out.push({ key: a['data-k'] != null ? a['data-k'] : a['data-k-html'], kind: a['data-k'] != null ? 'text' : 'html', lang, def: { v: stripTags(inner) }, page });
    }
  }
  const map = {};
  for (const s of out) { const o = map[s.key] || (map[s.key] = { key: s.key, kind: s.kind, page: s.page, def: {} }); if (s.kind === 'href' || s.kind === 'src') o.def = s.def.v; else o.def[s.lang] = s.def.v; }
  return Object.values(map);
}
module.exports = { tokenize, parseAttrs, stripTags, safeUrl, sanitize, extractLang, elementEnd, applySlots: applySlotsAll, applyIf, applyTokens, listSlots, VOID };

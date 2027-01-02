'use strict';
/**
 * Builds the Elegancia Dental site (whsto.com/Elegancia-Dental/) from dental-src/ into Elegancia-Dental/.
 * dental/ holds only redirects from the first address (printed QR codes and shared links keep working). Zero dependencies.
 *   node scripts/build-dental.js
 * Facts and text: dental-src/site.js. Clinic photos: dental-src/photos/ (see dental-src/README.md); photo sections only appear when photos exist.
 * Like hako-phone/, both folders are standalone: scripts/export-static.js and the panel's publish job never touch it.
 */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'dental-src'), BASE = '/Elegancia-Dental', ORIGIN = 'https://whsto.com';
const { CLINIC: C, WEEK, DAYS, NEEDS, OTHER, KINDS, T, MSG } = require('../dental-src/site');
const LANGS = ['fr', 'ar', 'en'], PRE = ['', 'ar/', 'en/'], PAGES = { home: '', book: 'rendez-vous/', priv: 'confidentialite/' };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const json = o => JSON.stringify(o).replace(/</g, '\\u003c');
const hm = m => String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const ltr = s => `<bdi dir="ltr">${s}</bdi>`;
const I = d => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = {
  tel: I('<path d="M5 4h4l1.500 4.500-2.300 1.700a12 12 0 005.600 5.600l1.700-2.300L20 15v4a1.500 1.500 0 01-1.600 1.500A15.500 15.500 0 013.500 5.600 1.500 1.500 0 015 4z"/>'),
  wa: I('<path d="M4 20l1.300-4A8 8 0 118.300 19z"/><path d="M9.200 8.800c-.3 2.600 3.200 6 5.900 5.900l.9-1.500-2-1.200-1 .8a4 4 0 01-1.900-1.900l.8-1-1.200-2z"/>'),
  menu: I('<path d="M4 8h16M4 16h16"/>'), x: I('<path d="M6 6l12 12M18 6L6 18"/>'),
  star: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.500l2.900 6.200 6.700.8-5 4.600 1.400 6.700-6-3.400-6 3.400 1.400-6.700-5-4.600 6.700-.8z"/></svg>',
};
const waLink = l => `https://wa.me/${C.wa}?text=${encodeURIComponent(T.hello[l])}`;
const ext = 'target="_blank" rel="noopener noreferrer"';

function buildDental({ out = path.join(ROOT, 'Elegancia-Dental'), photos = JSON.parse(fs.readFileSync(path.join(SRC, 'photos/photos.json'), 'utf8')), photoDir = path.join(SRC, 'photos') } = {}) {
  fs.rmSync(out, { recursive: true, force: true });
  const files = {}, put = (f, d) => { files[f] = d; };
  const bars = WEEK.filter(d => C.hours[d]).map(d => `.d${d}{--o:${(C.hours[d][0] - 540) / 6}%;--w:${(C.hours[d][1] - C.hours[d][0]) / 6}%}`).join('');
  const css = fs.readFileSync(path.join(SRC, 'style.css'), 'utf8') + bars + '\n', js = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8');
  put('assets/style.css', css); put('assets/app.js', js);
  for (const f of fs.readdirSync(path.join(SRC, 'fonts'))) put('assets/fonts/' + f, fs.readFileSync(path.join(SRC, 'fonts', f)));
  for (const f of fs.readdirSync(path.join(SRC, 'static'))) put('assets/' + f, fs.readFileSync(path.join(SRC, 'static', f)));
  for (const p of photos) for (const w of p.widths) for (const e of ['avif', 'webp']) put(`assets/photos/${p.id}-${w}.${e}`, fs.readFileSync(path.join(photoDir, `${p.id}-${w}.${e}`)));
  const v = crypto.createHash('sha256').update(css + js).digest('hex').slice(0, 10);
  const pic = (p, l, sizes, eager) => { const set = e => p.widths.map(w => `${BASE}/assets/photos/${p.id}-${w}.${e} ${w}w`).join(', '), big = p.widths[p.widths.length - 1];
    return `<picture><source type="image/avif" srcset="${set('avif')}" sizes="${sizes}"><img src="${BASE}/assets/photos/${p.id}-${big}.webp" srcset="${set('webp')}" sizes="${sizes}" alt="${esc(p.alt[l])}" width="${p.w}" height="${p.h}" ${eager ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'}></picture>`; };
  const heroP = photos.find(p => p.hero), street = photos.find(p => p.kind === 'facade' && !p.hero), equip = photos.filter(p => p.kind === 'equipment'), rooms = photos.filter(p => !['equipment', 'facade'].includes(p.kind));
  const gallery = (list, l) => `<div class="shots">${list.map(p => `<figure class="shot${p.w > p.h ? ' wide' : ''}"><button type="button" data-zoom>${pic(p, l, '(min-width:900px) 50vw, 92vw')}</button><figcaption>${esc(KINDS[p.kind][l])}</figcaption></figure>`).join('')}</div>`;

  LANGS.forEach((lang, l) => {
    const t = k => T[k][l], url = pg => `${BASE}/${PRE[l]}${PAGES[pg]}`, rate = l ? '4.8' : '4,8';
    const navIds = ['clinique', 'besoins', 'horaires', 'avis', 'contact'], links = navIds.map((id, i) => [url('home') + '#' + id, t('nav')[i]]);
    if (rooms.length + equip.length) links.splice(2, 0, [url('home') + '#photos', t('navPhotos')]);
    const status = `<p class="status" data-status hidden><i></i><span></span></p>`;
    const page = (pg, o, main) => put(PRE[l] + PAGES[pg] + 'index.html', `<!doctype html>
<html lang="${lang}" dir="${l === 1 ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'">
<title>${esc(o.title)}</title><meta name="description" content="${esc(o.desc)}"><meta name="robots" content="index,follow,max-image-preview:large"><meta name="referrer" content="strict-origin-when-cross-origin"><meta name="theme-color" content="#fbf7ef"><meta name="format-detection" content="telephone=no">
<link rel="canonical" href="${ORIGIN}${url(pg)}">${LANGS.map((x, i) => `<link rel="alternate" hreflang="${x}" href="${ORIGIN}${BASE}/${PRE[i]}${PAGES[pg]}">`).join('')}<link rel="alternate" hreflang="x-default" href="${ORIGIN}${BASE}/${PAGES[pg]}">
<meta property="og:site_name" content="${C.name}"><meta property="og:type" content="website"><meta property="og:title" content="${esc(o.title)}"><meta property="og:description" content="${esc(o.desc)}"><meta property="og:url" content="${ORIGIN}${url(pg)}"><meta property="og:locale" content="${['fr_FR', 'ar_DZ', 'en_US'][l]}"><meta property="og:image" content="${ORIGIN}${BASE}/assets/og.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${C.name}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${BASE}/assets/icon.svg" type="image/svg+xml"><link rel="icon" href="${BASE}/assets/icon-48.png" sizes="48x48" type="image/png"><link rel="apple-touch-icon" href="${BASE}/assets/icon-180.png">
<link rel="preload" href="${BASE}/assets/fonts/${l === 1 ? 'messiri-ar' : 'italiana'}.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="${BASE}/assets/fonts/${l === 1 ? 'plex-ar-400' : 'albert'}.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${BASE}/assets/style.css?v=${v}"><script src="${BASE}/assets/app.js?v=${v}" defer></script>${o.ld ? `<script type="application/ld+json">${json(o.ld)}</script>` : ''}</head>
<body class="p-${pg}"><a class="skip" href="#main">${t('skip')}</a>
<header class="top"><a class="mark" href="${url('home')}" lang="fr" dir="ltr">Elegancia Dental</a>
<nav class="links" aria-label="${t('menu')}">${links.map(([h, n]) => `<a href="${h}">${n}</a>`).join('')}</nav>
<div class="langs" role="group" aria-label="${t('lang')}">${LANGS.map((x, i) => `<a data-lang href="${BASE}/${PRE[i]}${PAGES[pg]}" lang="${x}" hreflang="${x}" aria-label="${['Français', 'العربية', 'English'][i]}"${i === l ? ' aria-current="true"' : ''}>${['FR', 'ع', 'EN'][i]}</a>`).join('')}</div>
<a class="btn small" href="${url('book')}">${t('bookShort')}</a>
<button class="burger" type="button" popovertarget="menu" aria-label="${t('menu')}">${IC.menu}</button></header>
<div id="menu" popover><button class="burger" type="button" popovertarget="menu" popovertargetaction="hide" aria-label="${t('close')}">${IC.x}</button><nav aria-label="${t('menu')}">${pg === 'home' ? '' : `<a href="${url('home')}">${t('home')}</a>`}${links.map(([h, n]) => `<a href="${h}">${n}</a>`).join('')}</nav></div>
<main id="main">${main}</main>
<footer><a class="mark" href="${url('home')}" lang="fr" dir="ltr">Elegancia Dental</a><p>${t('addrV')}<br><a href="tel:${C.tel}">${ltr(C.telShown)}</a></p><p><a href="${url('book')}">${t('book')}</a><br><a href="${url('priv')}">${t('privacy')}</a></p></footer>
<div class="dock"><a href="tel:${C.tel}">${IC.tel}<span>${t('call')}</span></a><a href="${waLink(l)}" ${ext}>${IC.wa}<span>WhatsApp</span></a>${pg === 'book' ? '' : `<a class="on" href="${url('book')}"><span>${t('bookShort')}</span></a>`}</div>
<script type="application/json" id="data">${json({ lang, hours: C.hours, days: DAYS[l], msgDays: DAYS.slice(0, 2), wa: C.wa, t: { open: t('open'), shut: t('shut'), shutToday: t('shutToday'), hm: t('hm'), mm: t('mm'), copied: t('copied'), close: t('close') }, ...(pg === 'book' ? { any: t('anyTime'), pick: t('pickDay'), today: t('today'), err: Object.fromEntries(Object.entries(T.err).map(([k, x]) => [k, x[l]])), msg: MSG, needs: Object.fromEntries([...NEEDS, ...OTHER].map(n => [n.id, n.t.slice(0, 2)])) } : {}) })}</script></body></html>
`);

    page('home', { title: t('title'), desc: t('desc'), ld: { '@context': 'https://schema.org', '@type': 'Dentist', '@id': `${ORIGIN}${BASE}/#clinic`, name: C.name, alternateName: ['Elegancia-Dental', 'Elegancìa Dental'], url: ORIGIN + url('home'), telephone: C.tel, image: `${ORIGIN}${BASE}/assets/og.jpg`, hasMap: C.maps, address: { '@type': 'PostalAddress', addressLocality: 'Es Senia', addressRegion: 'Oran', addressCountry: 'DZ' }, geo: { '@type': 'GeoCoordinates', latitude: C.geo[0], longitude: C.geo[1] }, availableService: NEEDS.map(n => ({ '@type': 'MedicalProcedure', name: n.t[l] })), openingHoursSpecification: WEEK.filter(d => C.hours[d]).map(d => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/' + DAYS[2][d], opens: hm(C.hours[d][0]), closes: hm(C.hours[d][1]) })) } },
`<section class="hero${heroP ? ' has-photo' : ''}"><div class="silk" aria-hidden="true"><canvas data-silk></canvas></div>${heroP ? `<div class="hero-ph">${pic(heroP, l, '(min-width:821px) 50vw, 100vw', true)}</div>` : ''}
<div class="hero-in"><h1>${t('h1')}</h1><p class="lead">${t('sub')}</p><div class="row"><a class="btn" href="${url('book')}">${t('book')}</a><a class="btn line" href="#clinique">${t('discover')}</a></div>
<div class="facts"><a class="rate" href="${C.maps}" ${ext}>${IC.star}<span>${ltr(rate + '/5')} ${t('rate')}</span></a>${status}</div></div></section>
<section class="about w" id="clinique"><h2 class="say">${t('about')}</h2><div class="about-b"><p>${t('aboutP')}</p><h3>${t('stepsT')}</h3><ol>${t('steps').map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join('')}</ol></div></section>
<section class="needs" id="besoins"><div class="w"><header><h2>${t('needsT')}</h2><p>${t('needsP')}</p></header><ul>${NEEDS.map(n => `<li><a href="${url('book')}?besoin=${n.id}"><b>${n.t[l]}</b><span>${n.d[l]}</span></a></li>`).join('')}</ul></div></section>
${rooms.length ? `<section class="photos w" id="photos"><h2>${t('photosT')}</h2>${gallery(rooms, l)}</section>` : ''}${equip.length ? `<section class="photos w"${rooms.length ? '' : ' id="photos"'}><h2>${t('techT')}</h2>${gallery(equip, l)}</section>` : ''}
<section class="hours" id="horaires"><div class="w"><header><h2>${t('hoursT')}</h2>${status}</header>
<table><tbody>${WEEK.map(d => { const h = C.hours[d]; return `<tr data-day="${d}"><th scope="row">${DAYS[l][d]}<em hidden>${t('today')}</em></th><td class="bar">${h ? `<i class="d${d}"></i>` : ''}<u hidden></u></td><td class="hh">${h ? ltr(hm(h[0]) + ' – ' + hm(h[1])) : t('closed')}</td></tr>`; }).join('')}</tbody></table>
<p class="warn">${t('hoursP')}</p><div class="row"><a class="btn gold" href="tel:${C.tel}">${IC.tel}${ltr(C.telShown)}</a><a class="btn ghost" href="${waLink(l)}" ${ext}>${IC.wa}WhatsApp</a></div></div></section>
<section class="rev w" id="avis"><p class="big" aria-label="${rate}/5">${ltr(`<span data-count="${C.rating}">${rate}</span><small>/5</small>`)}</p><div><h2>${t('revT')}</h2><p>${t('revP')}</p><a class="btn line" href="${C.maps}" ${ext}>${t('revA')}</a></div></section>
<section class="contact" id="contact"><div class="w card${street ? ' two' : ''}"><div><h2>${t('contactT')}</h2><dl><div><dt>${t('addr')}</dt><dd>${t('addrV')}</dd></div><div><dt>${t('plus')}</dt><dd>${ltr(C.plus)} <button class="copy" type="button" data-copy="${C.plus} Es Senia" hidden>${t('copy')}</button></dd></div><div><dt>${t('phone')}</dt><dd><a href="tel:${C.tel}">${ltr(C.telShown)}</a></dd></div><div><dt>WhatsApp</dt><dd><a href="${waLink(l)}" ${ext}>${ltr('+213 776 11 18 12')}</a></dd></div><div><dt>${t('access')}</dt><dd>${t('accessV')}</dd></div></dl><div class="row"><a class="btn" href="${C.maps}" ${ext}>${t('route')}</a><a class="btn line" href="${url('book')}">${t('book')}</a></div></div>${street ? `<div class="street">${pic(street, l, '(min-width:900px) 34vw, 86vw')}</div>` : ''}</div></section>`);

    page('book', { title: t('bT') + ' | ' + C.name, desc: t('bDesc') },
`<section class="book w"><header><h1>${t('bT')}</h1><p>${t('bP')}</p>${status}</header>
<noscript><p class="nojs">${t('nojs')} <a href="tel:${C.tel}">${ltr(C.telShown)}</a>, <a href="${waLink(l)}">WhatsApp</a></p></noscript>
<form id="book" novalidate autocomplete="on"><ol>
<li><fieldset data-f="need"><legend>${t('f1')}</legend><div class="picks">${[...NEEDS, ...OTHER].map(n => `<label><input type="radio" name="need" value="${n.id}"><span>${n.t[l]}</span></label>`).join('')}</div><p class="err" role="alert"></p></fieldset></li>
<li><fieldset data-f="day"><legend>${t('f2')}</legend><p class="lab" id="dl">${t('day')}</p><div class="days" role="group" aria-labelledby="dl"></div><p class="err" role="alert"></p><label class="fld"><span>${t('time')}</span><select name="time" disabled><option value="">${t('pickDay')}</option></select></label></fieldset></li>
<li><fieldset><legend>${t('f3')}</legend><label class="fld" data-f="name"><span>${t('name')}</span><input name="name" autocomplete="name" maxlength="80" required aria-describedby="e-name"><small class="err" id="e-name" role="alert"></small></label>
<label class="fld" data-f="tel"><span>${t('tel')}</span><input name="tel" type="tel" inputmode="tel" dir="ltr" autocomplete="tel" maxlength="20" required placeholder="0550 12 34 56" aria-describedby="e-tel"><small class="err" id="e-tel" role="alert"></small></label>
<label class="fld" data-f="note"><span>${t('note')}</span><textarea name="note" rows="3" maxlength="400" aria-describedby="h-note e-note"></textarea><small id="h-note">${t('noteH')}</small><small class="err" id="e-note" role="alert"></small></label>
<div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div></fieldset></li></ol>
<aside><div class="bubble"><div class="bh"><h2>${t('preview')}</h2><div class="ml" role="group" aria-label="${t('msgLang')}"><label><input type="radio" name="ml" value="0"${l === 1 ? '' : ' checked'}><span>Français</span></label><label><input type="radio" name="ml" value="1"${l === 1 ? ' checked' : ''}><span lang="ar">العربية</span></label></div></div><pre id="msg"></pre></div>
<button class="btn full" type="submit">${IC.wa}${t('send')}</button><p class="or">${t('orCall')} <a href="tel:${C.tel}">${ltr(C.telShown)}</a></p>
<div class="sent" role="status" tabindex="-1" hidden><h2>${t('sentT')}</h2><p>${t('sentP')}</p><a ${ext} href="https://wa.me/${C.wa}">${t('sentA')}</a></div></aside></form></section>`);

    page('priv', { title: t('privT') + ' | ' + C.name, desc: t('privDesc') }, `<section class="priv w"><h1>${t('privT')}</h1><p class="lead">${t('privDesc')}</p>${t('priv').map(([a, b]) => `<h2>${a}</h2><p>${b}</p>`).join('')}</section>`);
  });
  put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${Object.values(PAGES).flatMap(p => PRE.map(x => `  <url><loc>${ORIGIN}${BASE}/${x}${p}</loc>${PRE.map((y, i) => `<xhtml:link rel="alternate" hreflang="${LANGS[i]}" href="${ORIGIN}${BASE}/${y}${p}"/>`).join('')}<xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}${BASE}/${p}"/></url>`)).join('\n')}\n</urlset>\n`);
  for (const [f, d] of Object.entries(files)) { const p = path.join(out, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d); }
  return Object.keys(files);
}
/** The first address, /dental/: each page forwards to the same page at the new address (GitHub Pages has no server redirects). */
function buildRedirects({ out = path.join(ROOT, 'dental') } = {}) {
  fs.rmSync(out, { recursive: true, force: true });
  const write = (f, d) => { const p = path.join(out, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d); };
  write('go.js', "location.replace(document.querySelector('link[rel=canonical]').href + location.search + location.hash);\n");
  LANGS.forEach((lang, l) => { for (const p of Object.values(PAGES)) { const u = `${ORIGIN}${BASE}/${PRE[l]}${p}`;
    write(PRE[l] + p + 'index.html', `<!doctype html><html lang="${lang}"${l === 1 ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${C.name}</title><link rel="canonical" href="${u}"><script src="/dental/go.js"></script><meta http-equiv="refresh" content="0; url=${u}"></head><body><p><a href="${u}">${C.name}</a></p></body></html>\n`); } });
}
module.exports = { buildDental, buildRedirects };
if (require.main === module) { console.log('built ' + buildDental().length + ' files into Elegancia-Dental/'); buildRedirects(); }

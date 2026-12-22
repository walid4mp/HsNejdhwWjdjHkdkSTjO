'use strict';
// One-time import of the previous site's DATA_DIR/content.json (contact, store links, statuses, stats strip, extra buttons)
// into the new content model. Runs only when the new store has no published.json yet. The old file is never modified or
// deleted: a copy is kept next to it and everything that could not be mapped is listed in legacy-import-report.json.
const fs = require('fs'), path = require('path');
const { readJson, writeJson, clip } = require('./util');
const M = require('./model');

const APP_KEYS = { tikboost: 'tikboz', tikboz: 'tikboz', socialnova: 'whsto', whsto: 'whsto', kawn: 'kawn-library', 'kawn-library': 'kawn-library', sawt: 'sawt-aljazair', 'sawt-aljazair': 'sawt-aljazair', warhex: 'warhex' };
const rebrand = s => String(s == null ? '' : s).replace(/tikboost\.wh/gi, 'TIKBOZ').replace(/tikboost/gi, 'TIKBOZ');
const attempt = (fn, report, label) => { try { return fn(); } catch (e) { report.skipped.push(label + ': ' + e.message); return undefined; } };

function pagePathToScope(p, apps) {
  p = String(p || '');
  if (p === '/') return { scope: 'home', placement: 'support', app: null };
  const m = /^\/(?:apps\/)?([\w-]+)\/$/.exec(p); if (!m) return null;
  const id = APP_KEYS[m[1]] || m[1]; const app = apps.find(a => a.id === id || a.slug === id);
  return app ? { scope: 'app:' + app.id, placement: 'hero', app } : null;
}

// seed: the new seed object (mutated and returned). legacy: parsed old content.json.
function mergeLegacy(seed, legacy) {
  const report = { imported: [], skipped: [], notMigrated: [] };
  const cfg = (legacy && legacy.config) || {};
  // contact: official channels
  const ct = Object.assign({}, cfg.social || {}, cfg.contact || {});
  const next = Object.assign({}, seed.site.contact);
  for (const k of ['email', 'whatsapp', 'tiktok', 'instagram', 'facebook']) {
    if (typeof ct[k] !== 'string' || !ct[k].trim()) continue;
    const v = attempt(() => M.normalizeContact({ [k]: ct[k] })[k], report, 'contact.' + k);
    if (v) { if (next[k] !== v) report.imported.push('contact.' + k); next[k] = v; }
  }
  seed.site.contact = next;
  // stats strip
  if (Array.isArray(cfg.stats) && cfg.stats.length) {
    const st = cfg.stats.slice(0, 6).map(s => ({ n: clip(String(s && s.n), 12).trim(), ar: rebrand(clip(s && s.ar, 60)).trim(), en: rebrand(clip(s && s.en, 60)).trim() })).filter(s => s.n);
    if (st.length) { seed.site.stats = st; report.imported.push('site.stats'); }
  }
  // per-app status / store links
  for (const [key, st] of Object.entries(cfg.status || {})) {
    const app = seed.apps.find(a => a.id === APP_KEYS[key]); if (!app || !st) continue;
    app.status = { ar: rebrand(clip(st.ar, 40)).trim(), en: rebrand(clip(st.en, 40)).trim() }; report.imported.push('status.' + app.id);
    if (/^(version|الإصدار)\s*([\d.]+)/i.test(st.en || st.ar || '')) app.version = /([\d.]+)/.exec(st.en || st.ar)[1];
  }
  for (const [key, links] of Object.entries(cfg.stores || {})) {
    const app = seed.apps.find(a => a.id === APP_KEYS[key]); if (!app || !links) continue;
    if (links.play) { const v = attempt(() => M.url(links.play, 'play', { https: true }), report, key + '.play'); if (v) { app.play_url = v; report.imported.push('play.' + app.id); } }
    if (links.apk) {
      const u = clip(links.apk, 600).trim();
      if (/^\/uploads\/[\w.-]+\.apk$/i.test(u) || /^https:\/\/[^\s<>"']+$/i.test(u)) { app.apk_url = u; report.imported.push('apk.' + app.id); } else report.skipped.push(key + '.apk: unsupported link');
    }
    for (const k of Object.keys(links)) if (!['play', 'apk'].includes(k) && links[k]) report.notMigrated.push('stores.' + key + '.' + k + ' = ' + clip(String(links[k]), 80));
  }
  // page extras (buttons / videos / images / text)
  for (const [p, pg] of Object.entries(legacy.pages || {})) {
    const hit = pagePathToScope(p, seed.apps); const ex = (pg && pg.extra) || {};
    if (!hit) { if (Object.keys(ex).length || Object.keys((pg && pg.items) || {}).length) report.notMigrated.push('page ' + p); continue; }
    let order = 10 + seed.buttons.length;
    for (const b of ex.buttons || []) {
      const lab = rebrand(clip(b && b.l, 40)).trim() || rebrand(clip(b && b.u, 40));
      const nb = attempt(() => M.normalizeButton({ scope: hit.scope, placement: hit.placement, label: { ar: lab, en: lab }, url: b && b.u, mode: /^\//.test(String(b && b.u)) ? 'same' : 'new', enabled: true, order: order++, primary: false, kind: 'custom' }, null), report, 'button ' + lab);
      if (nb) { seed.buttons.push(nb); report.imported.push('button ' + hit.scope + ' ' + lab); }
    }
    const vid = (ex.videos || []).find(v => v && v.u);
    if (vid) {
      const v = attempt(() => M.media(vid.u, 'video', M.VID), report, 'video ' + p), poster = attempt(() => M.media(vid.poster || '', 'poster', M.IMG), report, 'poster ' + p);
      if (v) { if (hit.app) { hit.app.video = v; if (poster) hit.app.video_poster = poster; } else { seed.site.demo_video = v; if (poster) seed.site.demo_poster = poster; } report.imported.push('video ' + p); }
    }
    for (const im of ex.images || []) { const u = im && attempt(() => M.media(im.u, 'image', M.IMG), report, 'image ' + p); if (u && hit.app && hit.app.screenshots.length < 12) { hit.app.screenshots.push(u); report.imported.push('screenshot ' + p); } }
    if (ex.text) report.notMigrated.push('extra text of page ' + p);
    const n = Object.keys(pg.items || {}).length; if (n) report.notMigrated.push(n + ' inline text/link overrides on page ' + p + ' (the new texts come from the editable templates)');
  }
  return report;
}

// Returns a function usable as Store opts.transformSeed.
function legacyTransform(dataDir, log = console) {
  return seed => {
    const file = path.join(dataDir, 'content.json'); let legacy;
    try { legacy = readJson(file, null); } catch (e) { log.warn('[whsto] legacy content.json is unreadable, skipped: ' + e.message); return seed; }
    if (!legacy || typeof legacy !== 'object') return seed;
    const report = mergeLegacy(seed, legacy);
    try { fs.copyFileSync(file, path.join(dataDir, 'content.legacy.backup.json')); writeJson(path.join(dataDir, 'legacy-import-report.json'), Object.assign({ at: new Date().toISOString() }, report)); } catch (e) { log.warn('[whsto] could not write the legacy import report: ' + e.message); }
    log.log('[whsto] legacy content.json imported: ' + report.imported.length + ' values, ' + report.skipped.length + ' skipped, ' + report.notMigrated.length + ' not migrated (see legacy-import-report.json)');
    return seed;
  };
}
module.exports = { mergeLegacy, legacyTransform, APP_KEYS };

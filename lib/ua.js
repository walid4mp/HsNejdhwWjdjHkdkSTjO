'use strict';
// Coarse user-agent classification (browser family, OS family, device class). Only these labels are kept, never the UA string itself.
function parseUA(ua) {
  ua = String(ua || '');
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /FBAN|FBAV|Instagram|TikTok|musical_ly|BytedanceWebview/i.test(ua) ? 'In-app' : /Firefox\/|FxiOS/.test(ua) ? 'Firefox' : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other';
  const o = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const d = /iPad|Tablet|(Android(?!.*Mobile))/i.test(ua) ? 't' : /Mobi|iPhone|Android/i.test(ua) ? 'm' : 'd';
  return { b, o, d };
}
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|curl|wget|python-|go-http|java\/|axios|node-fetch|undici|httpclient|monitor|uptime|scan/i;
const isBot = ua => !ua || BOT.test(ua);
module.exports = { parseUA, isBot };

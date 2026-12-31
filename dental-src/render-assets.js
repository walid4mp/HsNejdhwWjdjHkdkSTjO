'use strict';
// Re-renders dental-src/static/og.jpg and the PNG icons from silk.webp, icon.svg and the font. Needs Playwright.
//   node dental-src/render-assets.js && node scripts/build-dental.js
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const O = path.join(__dirname, 'static/'), b64 = f => fs.readFileSync(path.join(__dirname, f)).toString('base64');
(async () => {
  const b = await chromium.launch(), q = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await q.setContent(`<style>@font-face{font-family:I;src:url(data:font/woff2;base64,${b64('fonts/italiana.woff2')})}body{margin:0;height:630px;background:linear-gradient(90deg,#fbf7ef 22%,#fbf7ef00 85%),url(data:image/webp;base64,${b64('static/silk.webp')}) center/cover;font-family:I;color:#2e2018}div{padding:140px 80px}h1{font-weight:400;font-size:136px;line-height:.98;margin:0 0 34px}p{font-size:44px;margin:0}img{position:absolute;right:96px;top:145px;width:340px}</style><img src="data:image/svg+xml;base64,${b64('static/logo.svg')}"><div><h1>Elegancia<br>Dental</h1><p>Es Senia, Oran</p></div>`);
  await q.evaluate(() => document.fonts.ready); await q.waitForTimeout(300); await q.screenshot({ path: O + 'og.jpg', type: 'jpeg', quality: 86 });
  for (const n of [48, 180]) { const i = await b.newPage({ viewport: { width: n, height: n } }); await i.setContent(`<style>body{margin:0;background:${n > 48 ? '#2e2018' : 'transparent'}}svg{display:block;width:${n}px}</style>` + fs.readFileSync(O + 'icon.svg', 'utf8')); await i.screenshot({ path: `${O}icon-${n}.png`, omitBackground: true }); }
  await b.close();
})();

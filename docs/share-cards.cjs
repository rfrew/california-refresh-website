// Render the 1200x630 share cards with the site's own fonts and logo, served from BASE.
// usage: node share.cjs http://127.0.0.1:8766 /out/dir
const { chromium } = require('/home/rfrew/.npm/_npx/e41f203b7505f1fb/node_modules/playwright');
const base = process.argv[2], out = process.argv[3];
const cards = {
  en: { h: 'Friendly, reliable home cleaning.', sub: 'San Luis Obispo County · Bilingual · Free quotes', url: 'californiarefresh.com', lang: 'en' },
  es: { h: 'Limpieza del hogar amable y confiable.', sub: 'Condado de San Luis Obispo<br>Bilingüe · Cotización gratis', url: 'californiarefresh.com/es', lang: 'es' },
};
const html = (c) => `<!DOCTYPE html><html lang="${c.lang}"><head><meta charset="utf-8"><style>
@font-face{font-family:'Fraunces';font-weight:400 700;src:url('/assets/fonts/fraunces-v40-latin.woff2') format('woff2')}
@font-face{font-family:'Inter';font-weight:400 700;src:url('/assets/fonts/inter-v21-latin.woff2') format('woff2')}
html,body{margin:0;background:#F8F9FB}
.card{width:1200px;height:630px;background:#F8F9FB;position:relative;display:flex;align-items:center;gap:60px;padding:0 84px 0 76px;box-sizing:border-box;font-family:'Inter',sans-serif;color:#15243D;overflow:hidden}
.card img{width:400px;height:auto;flex:none}
.text{flex:1;padding-bottom:6px}
h1{font-family:'Fraunces',Georgia,serif;font-weight:600;font-size:56px;line-height:1.12;margin:0 0 20px;letter-spacing:-0.01em}
p{font-size:25px;font-weight:500;color:#3F4F6B;margin:0 0 28px;line-height:1.4}
.url{display:inline-block;font-size:22px;font-weight:600;color:#1B5BAA;border-top:2px solid #DEE5EC;padding-top:18px}
.bar{position:absolute;left:0;right:0;bottom:0;height:10px;background:linear-gradient(90deg,#1B5BAA,#1FA39A)}
</style></head><body><div class="card"><img src="/assets/logo-full.png" alt=""><div class="text"><h1>${c.h}</h1><p>${c.sub}</p><div class="url">${c.url}</div></div><div class="bar"></div></div></body></html>`;
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/rfrew/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome' });
  for (const [lang, c] of Object.entries(cards)) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    await page.route(`${base}/share-${lang}.html`, r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html(c) }));
    await page.goto(`${base}/share-${lang}.html`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const fonts = await page.evaluate(() => [...document.fonts].map(f => `${f.family} ${f.weight} ${f.status}`));
    console.log(lang, fonts.join(' | '));
    await page.screenshot({ path: `${out}/share-${lang}.png`, clip: { x: 0, y: 0, width: 1200, height: 630 } });
    await page.close();
  }
  await browser.close();
})();

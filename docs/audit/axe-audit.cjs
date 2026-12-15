// Usage: node audit.cjs <baseUrl> <outJson>
// axe-core (wcag2a/aa/21aa/22aa + best-practice) in light and dark colour schemes, desktop and phone widths,
// plus horizontal-overflow and page-weight measurements. Uses copies already on disk; installs nothing.
const { chromium } = require('/home/rfrew/.npm/_npx/e41f203b7505f1fb/node_modules/playwright');
const fs = require('fs');
const axeSrc = fs.readFileSync('/home/rfrew/code/websites/caldera/node_modules/axe-core/axe.min.js', 'utf8');
const base = process.argv[2];
const out = process.argv[3];
const pages = ['/', '/es/', '/404.html', '/es/404.html'];
const viewports = { desktop: { width: 1280, height: 900 }, phone: { width: 390, height: 844 }, small: { width: 320, height: 640 } };
const schemes = ['light', 'dark'];

(async () => {
  const browser = await chromium.launch({ executablePath: '/home/rfrew/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome' });
  const results = [];
  for (const p of pages) for (const [vpName, vp] of Object.entries(viewports)) for (const scheme of schemes) {
    if (vpName === 'small' && scheme === 'dark') continue;
    const ctx = await browser.newContext({ viewport: vp, colorScheme: scheme, deviceScaleFactor: vpName === 'desktop' ? 1 : 2, isMobile: vpName !== 'desktop', hasTouch: vpName !== 'desktop' });
    const page = await ctx.newPage();
    const reqs = [];
    page.on('response', async (r) => {
      try { const b = await r.body(); reqs.push({ url: r.url(), type: r.request().resourceType(), bytes: b.length, status: r.status() }); } catch { reqs.push({ url: r.url(), type: r.request().resourceType(), bytes: 0, status: r.status() }); }
    });
    await page.goto(base + p, { waitUntil: 'networkidle' });
    // scroll through so lazy images load, then back to top
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
    await page.waitForLoadState('networkidle');
    await page.addScriptTag({ content: axeSrc });
    const axe = await page.evaluate(async () => {
      const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
      return { violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => ({ target: n.target.join(' '), summary: n.failureSummary })) })), incomplete: r.incomplete.map((v) => ({ id: v.id, n: v.nodes.length })) };
    });
    const overflow = await page.evaluate(() => {
      const de = document.documentElement;
      const wide = [];
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width && (r.right > de.clientWidth + 1 || r.left < -1)) {
          let anc = el.parentElement, clipped = false;
          while (anc && anc !== document.body) { const o = getComputedStyle(anc).overflowX; if (o === 'hidden' || o === 'clip') { clipped = true; break; } anc = anc.parentElement; }
          if (!clipped) wide.push((el.className && typeof el.className === 'string' ? el.tagName.toLowerCase() + '.' + el.className.split(' ')[0] : el.tagName.toLowerCase()) + ' r=' + Math.round(r.right));
        }
        if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible' && el.children.length === 0 && el.textContent.trim()) wide.push('text-overflow:' + el.tagName.toLowerCase() + ' "' + el.textContent.trim().slice(0, 30) + '"');
      }
      return { docScroll: de.scrollWidth, client: de.clientWidth, wide: [...new Set(wide)].slice(0, 15) };
    });
    const imgs = await page.evaluate(() => [...document.images].map((i) => ({ src: i.currentSrc.split('/').pop(), natural: i.naturalWidth + 'x' + i.naturalHeight, shown: Math.round(i.getBoundingClientRect().width) + 'x' + Math.round(i.getBoundingClientRect().height), loading: i.loading })));
    if (scheme === 'light' && (p === '/' || p === '/404.html')) await page.screenshot({ path: `${out.replace(/\.json$/, '')}-${p === '/' ? 'home' : '404'}-${vpName}.png`, fullPage: vpName !== 'desktop' ? false : false });
    results.push({ page: p, vp: vpName, scheme, axe, overflow, weight: { total: reqs.reduce((s, r) => s + r.bytes, 0), byType: reqs.reduce((m, r) => ((m[r.type] = (m[r.type] || 0) + r.bytes), m), {}), count: reqs.length, reqs }, imgs });
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(out, JSON.stringify(results, null, 1));
  for (const r of results) {
    console.log(`\n== ${r.page} ${r.vp} ${r.scheme}  weight=${(r.weight.total / 1024).toFixed(0)}KB reqs=${r.weight.count}  overflow=${r.overflow.docScroll}/${r.overflow.client}`);
    for (const v of r.axe.violations) console.log(`  [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length}) -> ${v.nodes.slice(0, 4).map((n) => n.target).join(' | ')}`);
    if (r.overflow.wide.length) console.log('  overflow:', r.overflow.wide.join(', '));
  }
})().catch((e) => { console.error(e); process.exit(1); });

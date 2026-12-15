// Serves the NEW site (from 127.0.0.1:8766) with the headers from _headers, splices in Cloudflare's real
// injected bot-check script (fetched from the live site), proxies /cdn-cgi/* to the live site, then checks
// in Chromium: CSP violations, console errors, font loading, the bot-check script loading, and the quote
// form's failure/success flows with Formspree stubbed.
const http = require('http'), https = require('https'), fs = require('fs');
const { chromium } = require('/home/rfrew/.npm/_npx/e41f203b7505f1fb/node_modules/playwright');
const UP = 'http://127.0.0.1:8766', LIVE = 'www.californiarefresh.com', PORT = 8767;
const headersFile = fs.readFileSync(require('path').join(__dirname, '..', '..', '_headers'), 'utf8');
// take the "/*" block only
const star = headersFile.split(/\n(?=\S)/).find(b => b.startsWith('/*'));
const HEADERS = star.split('\n').slice(1).filter(l => /^\s+\S/.test(l) && !l.trim().startsWith('!')).map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; });
console.log('headers applied:', HEADERS.map(h => h[0]).join(', '));
function get(url) { return new Promise((res, rej) => { (url.startsWith('https') ? https : http).get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, r => { const c = []; r.on('data', d => c.push(d)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(c) })); }).on('error', rej); }); }
(async () => {
  const live = (await get(`https://${LIVE}/`)).body.toString();
  const m = live.match(/<script>(\(function\(\)\{function c\(\)[\s\S]*?)<\/script>/);
  if (!m) throw new Error('no injected script found in live HTML');
  const injected = `<script>${m[1]}</script>`;
  console.log('injected script length', m[1].length);
  const srv = http.createServer(async (req, res) => {
    if (req.url.startsWith('/cdn-cgi/')) {
      https.get({ host: LIVE, path: req.url, headers: { 'User-Agent': req.headers['user-agent'] || 'Mozilla/5.0', 'Accept': '*/*' } }, r => { res.writeHead(r.statusCode, { 'content-type': r.headers['content-type'] || 'text/plain' }); r.pipe(res); }).on('error', () => { res.writeHead(502); res.end(); });
      return;
    }
    const u = await get(UP + req.url);
    const h = { 'content-type': u.headers['content-type'] || 'application/octet-stream' };
    for (const [k, v] of HEADERS) h[k] = v;
    let body = u.body;
    if ((u.headers['content-type'] || '').includes('text/html')) body = Buffer.from(body.toString().replace('</body>', injected + '\n</body>'));
    res.writeHead(u.status, h); res.end(body);
  }).listen(PORT, '127.0.0.1');
  const browser = await chromium.launch({ executablePath: '/home/rfrew/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome' });
  let fail = 0;
  for (const path of ['/', '/es/', '/404.html', '/es/404.html']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const consoleErr = [], reqs = [];
    await page.addInitScript(() => { window.__cspv = []; document.addEventListener('securitypolicyviolation', e => window.__cspv.push(e.violatedDirective + ' -> ' + (e.blockedURI || e.sourceFile || '?'))); });
    page.on('console', msg => { if (msg.type() === 'error' || msg.type() === 'warning') consoleErr.push(msg.type() + ': ' + msg.text().slice(0, 200)); });
    page.on('pageerror', e => consoleErr.push('pageerror: ' + e.message));
    page.on('response', r => reqs.push(`${r.status()} ${r.url().replace('http://127.0.0.1:' + PORT, '')}`));
    const resp = await page.goto(`http://127.0.0.1:${PORT}${path}`, { waitUntil: 'networkidle' });
    const csp = resp.headers()['content-security-policy'];
    await page.evaluate(() => document.fonts.ready);
    const fonts = await page.evaluate(() => [...document.fonts].map(f => `${f.family}/${f.weight}:${f.status}`));
    const cspv = await page.evaluate(() => window.__cspv);
    const jsd = reqs.filter(r => r.includes('challenge-platform'));
    const ok = cspv.length === 0 && fonts.every(f => f.endsWith('loaded')) && csp && !consoleErr.some(e => /Content Security Policy|Refused/.test(e));
    if (!ok) fail++;
    console.log(`\n== ${path} ${ok ? 'OK' : 'PROBLEM'}`);
    console.log('  CSP header present:', !!csp, '| fonts:', fonts.join(' '));
    console.log('  bot-check requests:', jsd.length ? jsd.join(' ; ') : 'none (404 pages have no injected script in this test)' );
    console.log('  CSP violations:', cspv.length ? cspv : 'none');
    if (consoleErr.length) console.log('  console:', consoleErr);
    if (path === '/' || path === '/es/') {
      // form flows: 500 -> abort -> 200
      const fill = async () => { await page.fill('#name', 'Test Person'); await page.fill('#email', 'test@example.com'); await page.fill('#message', 'Two bedrooms, one bath.'); await page.fill('#city', 'SLO'); };
      let mode = '500';
      await page.route('https://formspree.io/**', r => { if (mode === '500') r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"x"}' }); else if (mode === 'abort') r.abort('failed'); else r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
      await fill();
      await page.click('button[type=submit]');
      await page.waitForSelector('#formError.show', { timeout: 5000 });
      const kept = await page.inputValue('#message');
      const btn = await page.$eval('button[type=submit]', b => b.disabled);
      const errText = (await page.textContent('#formError')).trim().replace(/\s+/g, ' ');
      console.log(`  500 -> error shown: "${errText.slice(0, 60)}…" | input kept: ${kept === 'Two bedrooms, one bath.'} | button re-enabled: ${!btn}`);
      mode = 'abort';
      await page.click('button[type=submit]');
      await page.waitForSelector('#formError.show', { timeout: 5000 });
      console.log('  network error -> error shown:', await page.isVisible('#formError'));
      mode = '200';
      await page.click('button[type=submit]');
      await page.waitForSelector('#formSuccess.show', { timeout: 5000 });
      const succ = (await page.textContent('#formSuccess')).trim();
      console.log(`  200 -> success: "${succ}" | error hidden: ${!(await page.isVisible('#formError'))} | form reset: ${(await page.inputValue('#message')) === ''}`);
      // skip link
      await page.goto(`http://127.0.0.1:${PORT}${path}`);
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => { const a = document.activeElement; const r = a.getBoundingClientRect(); return { text: a.textContent.trim(), cls: a.className, visible: r.top >= 0 && r.height > 0 }; });
      console.log('  first Tab focuses:', JSON.stringify(focused));
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      console.log('  after skip link + Tab, focus is in main:', await page.evaluate(() => !!document.activeElement.closest('main')));
    }
    await page.close();
  }
  await browser.close(); srv.close();
  console.log(fail ? `\n${fail} page(s) with problems` : '\nALL OK');
})();

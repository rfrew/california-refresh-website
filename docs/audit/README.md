# Audit scripts (not published: `docs` is in `.assetsignore`)

Used for the 2026-12-14 audit. They install nothing: they borrow copies already on this server
(Playwright from the npx cache, axe-core from a sibling project, Chromium from `~/.cache/ms-playwright`).
If one of those paths has moved, find another with
`find ~/.npm/_npx ~/code -maxdepth 4 -type d \( -name playwright -o -name axe-core \) -path '*node_modules*'`.

```sh
# serve a copy of the published files (never the repo itself, so nothing is written into it)
S=$(mktemp -d); cp -r index.html 404.html robots.txt sitemap.xml es assets "$S"/
python3 -m http.server 8765 --bind 127.0.0.1 --directory "$S" &

python3 -I docs/audit/health.py .                               # HTML balance, ids, labels, JSON-LD, local files, EN/ES <style> parity, i18n keys, Formspree id, img sizes
node docs/audit/axe-audit.cjs http://127.0.0.1:8765 "$S/axe.json"  # axe WCAG 2.2 AA + best practice, light/dark, 1280/390/320 px, overflow, page weight
node ~/.claude/plugins/cache/hallmark/hallmark/2.0.0/hallmark/scripts/sloplint.mjs "$S"   # static tier only (render tier needs puppeteer-core)
```

Added 2026-12-15:

```sh
# CSP, fonts, bot-check script and the quote form. Serves the copy on :8766 again on :8767 with the
# headers from `_headers`, splices in the inline script Cloudflare injects on the live site, proxies
# /cdn-cgi/* to the live site, and stubs Formspree (500, network error, 200). Nothing is sent to Formspree.
node docs/audit/csp-form-check.cjs

# Re-render the share cards (assets/share-en.jpg, share-es.jpg) after a tagline change: writes PNGs to the
# output folder; convert to JPEG (quality 90, under 200 KB) with PIL and copy into assets/.
node docs/share-cards.cjs http://127.0.0.1:8765 /tmp/out
```

After a merge, check the headers on the live site, since Wrangler can't be run here without installing it:
`curl -sI https://www.californiarefresh.com/ | grep -i 'content-security\|x-content\|referrer\|permissions\|x-frame'`,
`curl -sI https://www.californiarefresh.com/assets/fonts/inter-v21-latin.woff2 | grep -i cache-control` (a year, immutable),
`curl -sI https://www.californiarefresh.com/assets/logo-full.png | grep -i cache-control` (a day), and
`curl -sI https://www.californiarefresh.com/_headers` (should be 404). Then open the site with the browser console
open: there must be no "Refused to …" CSP errors, and the quote form must still submit.

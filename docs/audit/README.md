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

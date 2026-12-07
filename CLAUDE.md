# California Refresh Cleaning website

Bilingual marketing site for a home cleaning business in San Luis Obispo County, owned by Yesenia and
Oscar. English at https://www.californiarefresh.com/, Spanish at `/es/`. Plain HTML with CSS and JS
inlined, no build step, no dependencies. `README.md` documents structure, local preview, Cloudflare
hosting and the contact form in detail; read it before changing anything.

## Rules
- English and Spanish are two files, `index.html` and `es/index.html`, kept in step by hand. Any content
  or style change goes in both, translated for the Spanish page. Their `<style>` blocks must stay identical.
  The same applies to `404.html` and `es/404.html`.
- The client asked (Nov 2026) that no photos of the owners or staff appear on the site. Do not add any.
- Do not change the Formspree form id; it is in both pages and belongs to the business's account.
- New or changed pages: update `sitemap.xml`. Photos go in `assets/photos/` as web-sized JPEG/WebP;
  originals live on the NAS, not in git. `.assetsignore` lists files that must not be published.
- Deploys are automatic: every push to `main` runs `.github/workflows/deploy.yml` to the business's
  Cloudflare account. Merging a PR publishes immediately, so get both languages right in the same PR.
- Preview locally with `python3 -m http.server 8000` from the repo root (paths are root-relative).

## Unattended runs
Change requests may arrive by email and run without a human present. Keep to the request, commit on the
task branch, never push or deploy; a PR is opened for Rob to review.

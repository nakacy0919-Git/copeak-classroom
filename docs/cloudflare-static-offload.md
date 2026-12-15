# Phase 12 — static-only Cloudflare Pages mirror

Keep cc.pic-speak-story.com on Vercel. Authentication, Supabase RLS, API endpoints, signed R2 access, local storage, and Copeak/PicSpeak/VocaDash message origins are unchanged. Do not move the application HTML, change DNS, or create a Pages Function for this stage.

## Pages configuration

- Repository: nakacy0919-Git/copeak-classroom
- Suggested project name: copeak-classroom-assets (if available)
- Framework preset: None
- Production branch for this isolated asset mirror: perf/cloudflare-phase12 (use main only after the corresponding release is merged)
- Build command: npm run build:pages
- Build output directory: dist-pages
- Node.js: 22 (same major version for both builds)
- No server credentials or environment variables needed in Pages.

The build exports only hashed CSS/JS bundles, public manifest, headers and minimal index/404. Static files have anonymous CORS and immutable cache. Do not enable Cloudflare Access on the selected asset deployment: browser modules must remain publicly readable.

## Activation sequence

1. Deploy the exact release commit to Pages. Inspect its unique deployment URL (hash.project.pages.dev, not a mutable alias).
2. Set CLASSROOM_ASSET_ORIGIN to that HTTPS URL for a Vercel **preview** build only. Never use the example hostname literally.
3. The Vercel build verifies every asset's SHA-256, MIME, immutable caching and CORS before rewriting student/teacher bundle references. A mismatch fails the build; without the variable all original Vercel URLs remain.
4. Verify logged-in student and teacher flows: login, Copeak audio, assignment launch/save, VocaDash/PicSpeak results, OCR, Gradebook and CSV, including iPad Safari. Inspect Network to verify actual origin and request counts.
5. Only after approval, use the verified matching Pages deployment for the production build. Do not delete the referenced Pages deployment while it is in use. Each release needs a new matching Pages deployment URL.
6. Rollback: remove CLASSROOM_ASSET_ORIGIN from the relevant environment and rebuild, or roll back to the previous working Vercel deployment. No DNS changes needed.

Static asset offload is not a promise that Supabase, R2 operations, or Vercel Functions are free. Measure real traffic and costs after activation.

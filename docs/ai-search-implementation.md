# SO/ FACET AI-search implementation — PR #87

Branch: `feat/ai-search-complete`, targeting `SO-FACET/Pin_ball_Game/main`. Latest main (including PR #88 approved shop policies) is merged into this branch. No production deployment, PR merge, account/configuration change, real OTP or reward write is authorized or performed.

Master brief: https://app.notion.com/p/SO-FACET-website-changes-for-AI-search-43077fd2b504814398a2f77e62711b05

Re-read all **eight sections and both schema examples** on 9 December 2026. The earlier audit missed virtualized content below section four; that audit was incomplete. The checklist below supersedes it. “Implemented” means reviewable in this PR, not deployed or indexed.

## Notion checklist

### 1. Text in HTML

- [x] Homepage readable approved copy and one semantic, whole-word H1; preserve existing visual animation.
- [x] About and existing coin FAQs rendered from their original React components at build time (`scripts/build-search-html.mjs`, `search-rendered.json`, `seo.mjs`); no-JavaScript visibility fixes.
- [x] Six collection pages and `/faq` return complete HTML using existing approved descriptions/answers (`search-pages.mjs`, `content/collections.json`).
- [x] `/journal` and article rendering/templates implemented; unpublished copy never exposed in production.
- [ ] Publish actual journal content: approved articles, author names, publication/updated dates and any licensed images are still needed.
- [ ] Any replacement copy promised in Notion remains an editorial dependency; existing approved text is reused meanwhile.

### 2. Crawler access

- [x] Preserve wildcard robots allow for GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot, Google-Extended, Googlebot and Bingbot. Noindex pages are not disallowed.
- [x] Automatic sitemap from static registry, approved new pages/articles and configured catalogue; no invented daily timestamps. An upstream catalogue failure returns 503 rather than silently deleting product URLs.
- [x] Local HTTP tests compare normal/search/AI user agents.
- [ ] Actual provider-IP access through Railway/CDN must be verified after approved deployment. A spoofed user-agent test does not prove vendor network access.

### 3. Product pages — deferred by owner

- [x] Existing read-only Medusa adapter, product HTML/schema and gated Google/Microsoft feed exporters are retained, not duplicated or activated.
- [ ] Storefront launch domain, exact variant handoff, checkout/fulfilment and Merchant Center connection: explicitly deferred.
- [ ] Real individual IGI report numbers (none in the previous 310-product public audit) and missing weights require catalogue data. Never substitute an IGI label for a report number or invent prices/certifications.
- [ ] Merchant accounts/claimed domains/feed diagnostics and activation remain deferred. Both feed gates default off.

### 4. Schema and llms.txt

- [x] Reuse existing homepage WebSite/Organization graph without duplicate Organization objects. Add the Notion Organization description, founding date, aliases and existing wordmark URL; retain verified Facebook and other existing social URLs.
- [x] FAQPage matches visible FAQ answers; Article schema matches approved author/published/modified data.
- [x] Existing approved llms.txt retained and collection/FAQ links added.
- [ ] Live Google Rich Results Test and URL Inspection follow deployment approval. Local schema parsing/escaping tests are not presented as Google's certification.

### 5. Bing and indexing

- [x] Optional Google/Bing verification meta hooks and dry-run-by-default Google sitemap submission script.
- [x] IndexNow public key file, clean production URL validation, authenticated manual notification endpoint and CLI.
- [x] Automatic publish/update/deletion notifications (`indexnow-publisher.mjs`): opt-in production job compares persistent hashes of published first-party HTML after startup and every 15 minutes; submits only changed URLs and saves hashes only after accepted submission. Failed submissions retry; concurrent ticks coalesce. Pending/private pages and deferred products are excluded.
- [ ] Supply/verify Google Search Console and Bing Webmaster ownership, submit sitemap and confirm processing. Account details are deferred by owner.
- [ ] Enable IndexNow only after approval: `INDEXNOW_KEY`, `INDEXNOW_SUBMISSIONS_ENABLED=true`, `INDEXNOW_AUTOPUBLISH=true`; persistent `DATA_DIR` required for deduplication across restarts. `INDEXING_ADMIN_SECRET` protects the separate manual endpoint. Defaults remain off; builds/tests send no real indexing notifications.

### 6. Name and titles

- [x] Every registered page and new generated page uses `<Page> | SO/ FACET (SOFACET) lab-grown diamond jewellery`. Registry also drives client-side route metadata.
- [x] Server HTML includes `2026 SO/ FACET (SOFACET). Lab-grown diamond jewellery from India.` footer, without duplicating it on generated reading pages.
- [x] Existing canonical/social metadata, icons, responsive layouts and typography retained.

### 7. New pages

- [x] `/faq` with factual existing FAQ/catalogue-based answers and approved delivery answers.
- [x] Journal template: byline, published and visible “Updated” dates, accessible captioned tables with escaped cells, matching Article schema. Validate approved content before publication.
- [x] `/returns`, `/exchange`, `/buyback`, `/shipping` reuse approved HTML from main's `/shop-policies/returns-and-refunds` and `/shop-policies/terms-of-sale`, with links to the complete source/PDF. No draft storefront policies promoted. Approved source effective-date limitations remain visible.
- [x] `/press` structure/routing and explicit local review placeholder.
- [ ] Approved press contact/kit/coverage and real journal content still missing. Unapproved press/empty journal are 404/noindex in production and excluded from sitemap. Preview is local development/test only, never production.

### 8. Speed

- [x] Pinball loads after an explicit Play action, not scrolling to the last frame or an entrance rendering error. Existing direct `/game` navigation, refresh/back restoration and loader/coins logic remain supported.
- [x] Select the actual `/game` anchor explicitly; preserve About navigation. No confirmed pre-existing About-link bug: the previous exact class selector already distinguished it.
- [x] Preserve existing 53 KB WebP opening poster, responsive/compressed hero media and 3D/video animation. Cache catalogue reads for 60 seconds, deduplicate concurrent reads, ETag/304 generated HTML, lazy-load non-primary images, self-host fonts, no new reading-page browser JS dependencies.
- [ ] Okara High/Critical list is not present in this repository/brief. Need the actual report to map and verify those findings; do not invent its contents.
- [ ] Mobile performance score >=70 and LCP <4 seconds require measured validation. No production target attainment is claimed. Keep existing animations rather than silently removing them to improve a score.

## Implementation boundaries

The approved policy documents from main are authoritative; `search-pages.mjs` loads their article HTML directly and fails if the source sections are missing. The JSON file still contains historical empty editorial entries; runtime policy approval is derived from these approved repository documents. Press and articles remain editorially gated. Existing version/effective-date language is not changed into a launch promise.

The actual catalogue is Medusa, not an invented static product list. Public Store API only, INR region, approved enquiry-only preview endpoint, selected metadata allowlist, no admin credentials/customer data. No catalogue writes. Previous audit: 310 products, 6,054 priced variants, 83 enquiry-only pieces, zero exposed individual report numbers and 18 missing diamond weights. This historical audit is not a new inventory count.

The automatic IndexNow job runs in the deployed application only after explicit opt-in; it hashes the actual rendered published first-party pages, including current policy/schema/footer output. `DATA_DIR/indexnow-published.json` holds accepted fingerprints; failed sends never advance state. First activation submits the current published pages once. Deletions notify previously published URLs. It does not submit private screens, pending placeholders, catalogue/merchant endpoints or staging URLs. Keys remain in environment variables; logs contain counts/status only. No production activation occurs in this PR.

## Review/testing

Run Node 24+: `npm run build`, `node --test --test-concurrency=1 tests/*.test.mjs`, `npm run smoke`, and `node scripts/browser-search-smoke.mjs` with `SOFACET_PLAYWRIGHT_PATH` if needed. Browser checks cover desktop/mobile, no-JavaScript content, policy tables/overflow and click-only game loading with a fixture child/rewards server. No real customer OTP/credits.

The main merge preserves PR #88 policies, original PDFs, cookie settings and registration routes. The sole merge conflict was the SEO sitemap test; its resolution checks the union of main's approved pages and this branch's generated routes. No production main commits are overwritten, and no PR is merged/deployed.

Latest execution results are recorded in `docs/ai-search-test-results.json`. Earlier 8 December results (815 full tests) are historical; do not mistake them for current GitHub check status. GitHub checks may run after pushing; cancelled checks are not reported as passing.

## External completion after approval

- Provide approved journal/press content and any replacement copy.
- Provide Okara's report and verify mobile PageSpeed targets.
- Supply deferred ownership/account/domain decisions when ready; activate IndexNow only on the approved live site.
- After deployment: Rich Results, actual crawler network access, canonical/robots inspection, Google/Bing sitemap processing. Storefront/Merchant work remains deferred.
- Search inclusion/AI citations are not guaranteed by structured data or indexing submissions.

## Official references

- https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
- https://developers.openai.com/api/docs/bots
- https://www.indexnow.org/documentation
- https://developers.google.com/webmaster-tools/v1/sitemaps/submit
- https://support.google.com/merchants/answer/12631822
- https://help.ads.microsoft.com/apex/index/3/en/60048

## 9 December verification

- Production build passed. Full Node regression: **821 passed, 0 failed**.
- Final focused search/schema/publishing and entrance-handoff checks: **54 passed, 0 failed**.
- Chromium desktop/mobile and no-JavaScript reading pages passed; Play requests only after click, using a fixture child. Existing smoke test passed.
- Local Lighthouse 13.7.0, default mobile simulation: **44 performance**, **13,229 ms LCP**, **3,671 ms total blocking time**. Not a deployed PageSpeed comparison. The 70+/4-second goals are **not complete**. See `ai-search-performance-2026-12-09.json`.
- No real OTP, account/config changes, indexing requests or production deployments.

Generated Three.js bundles preserve upstream GLSL whitespace; whitespace validation is applied to authored source, excluding generated entrance JavaScript.

# SO/ FACET AI-search implementation

Base: production `SO-FACET/Pin_ball_Game` main `452cea37df2f7dc16afbbd24092e81ba37c879a3`, verified against Railway deployment `e19915a3-9643-44d6-ae2c-4e33ef71dd1e`. No deployment, merge, Meta/account changes, real OTP or production writes performed.

Master brief: https://app.notion.com/p/SO-FACET-website-changes-for-AI-search-43077fd2b504814398a2f77e62711b05 — read 8 December 2026. The page has four numbered sections and no referenced schema code blocks. The user's latest instruction adds policy/press pages, Bing/Google setup, IndexNow and performance work; these are included in this PR's scope.

## Checklist and evidence

| Requirement | Implementation | Status / dependency |
|---|---|---|
| Homepage complete words and readable HTML | Existing `entrance-3d.html` semantic H1 preserved; existing SEO regression asserts one H1 and brand/diamond wording | Preserved. Additional promised copy not supplied |
| About and existing coin FAQs full HTML | `scripts/build-search-html.mjs` pre-renders exact current React components into `search-rendered.json`; `seo.mjs` injects it, including no-JS visibility fixes | Implemented, full existing content; client effects retained |
| Six collections | `/collections/so-{me,icon,pop,chrome,grand,sexy}`, plus index | Implemented using exact existing approved `llms.txt` descriptions and live Medusa products |
| Jewellery FAQ | `/faq`, answers reused from published basics section | Implemented; additional launch-specific answers require approval |
| Journal, Article schema | `/journal`, validated content model and `/journal/<slug>`, Article author/date metadata | Implemented publishing pipeline; no approved articles provided. Empty index is noindex |
| Returns, exchange, buyback, shipping, press | Dedicated routes, content approval checks | Routes implemented, review-only placeholders, unavailable in production. Approved content is missing; these are NOT completed policy/press publications |
| Metadata | Existing `renderSEO` extended for dynamic content; clean canonicals, OG/Twitter, existing assets/fallbacks | Implemented |
| Organization + WebSite | Existing homepage graph retained, not duplicated | Preserved; existing conditional logo remains dependent on approved asset |
| FAQPage | Generated from exact visible answers | Implemented; no promise of Google FAQ rich results |
| Product information and Product schema | `commerce-catalog.mjs`, `/products/<handle>?variant=<id>`, `search-pages.mjs` | Implemented, live audit renders 310 products including 83 explicitly approved enquiry-only previews; 6,054 priced variants. Enquiry pieces have no offers |
| IGI report number | Reads only explicit public report-number fields, never substitutes certification label | BLOCKED data: zero of 310 products exposes a report number. 18 pieces also have no diamond weight |
| Product delivery time/policies | Approved shipping paragraphs and policy links in product HTML | Links implemented; factual delivery content BLOCKED approved policy |
| Merchant feeds | `/feeds/google.xml`, `/feeds/bing.xml`, Google-compatible RSS XML shared by both | Exporter implemented/tested; live activation/connection BLOCKED below |
| Sitemap | Existing sitemap expanded to public static pages, articles and actual catalogue handles; actual timestamps where available, no synthetic daily lastmod | Implemented. Upstream failure returns 503 rather than silently deleting product URLs; unconfigured installations retain original/static sitemap |
| Crawler access | Existing wildcard allow retained; readable content is identical for users and bots | Code verified. Railway/CDN configuration untouched; real vendor-IP edge access still external verification |
| Google/Bing ownership | Optional escaped verification meta values; protected setup instructions | Implemented hooks; values absent in current production environment |
| Google sitemap submission | Dry-run-by-default operator script using official Search Console API | Implemented, not submitted; verified-property OAuth required |
| Bing indexing | Sitemap discovery + verification meta + IndexNow | Implemented hooks; Webmaster property verification and sitemap registration require account owner |
| IndexNow | Validated key file, authenticated notify endpoint, explicit operator CLI; clean current indexable URLs only at endpoint | Implemented/tested; key/enable flag/admin credential absent. No submission performed |
| llms.txt | Existing approved text retained, six collection and jewellery FAQ links appended | Implemented; promised replacement text not supplied |
| Performance | 60s catalogue cache, concurrent upstream-request deduplication, ETag/304 on generated responses, lazy non-primary images, self-hosted fonts, zero new browser JS/dependencies on reading/product pages | Implemented; cold whole-catalogue audit roughly 5–6s, not a Lighthouse performance claim |
| Rich Results Test | Local JSON parsing, HTML/schema agreement and injection tests | Automated checks implemented; public URL Rich Results Test must run after approved deployment, not falsely reported as completed |

## Approved content and blockers

`content/search-content.json` is the editorial publishing source; `content/collections.json` contains the approved collection descriptions. The browser About bundle imports only collection descriptions, not unpublished editorial content. Collection wording is copied verbatim from the published reference file. Jewellery FAQ answers are imported from the already published FAQ. Existing About content is rendered directly, not paraphrased.

The five policy/press entries have `approved:false` and empty paragraphs; journal has no articles. These routes show explicit noindex review placeholders only with `SEARCH_CONTENT_PREVIEW=true` outside production. Production always returns 404 until approved, even if that flag is enabled; pending routes are omitted from public navigation and policy links. They are not linked as completed policies in schema or submitted to search engines. Replace paragraphs with reviewed content and set `approved:true` only after approval. Article entries require `approved`, unique slug, title, description, named author, publication date, optional modified date/image and paragraph array; invalid approved content fails module loading/build tests.

The launch date in the internal brief is not published as a public launch promise. Existing wording remains unchanged until approved.

The real catalogue is Medusa at `https://backend-production-082b.up.railway.app`; source is its public Store API with an INR region and the explicitly approved `/store/custom/catalog-preview` endpoint. No admin API or customer data is needed. The public adapter exposes only selected display fields, never arbitrary metadata/source provenance. Draft previews have no purchasable variants. No product prices, images, variants, inventory or certificates are written.

The existing purchase destination is `https://storefront-production-4d14.up.railway.app/collections/<handle>`. `COMMERCE_STOREFRONT_URL` can select the approved production shop. The current shop adapter does not establish that `?variant=` preselects the intended variant: this must be resolved in the ecommerce app or explicitly verified before merchant activation. This PR is restricted to Pin_ball_Game and therefore does not modify the other app. The informational product page itself correctly selects/renders `?variant=<id>` server-side.

Merchant activation requires:

- Approved shipping/return policies published in the content file.
- A working, verified purchase destination, exact variant handoff, actual payment/checkout and fulfilment availability.
- Account owner access to Google Merchant Center and Microsoft Merchant Center, verified/claimed domain and approved business information. Supply account IDs through normal chat; provide credentials only via secure secret entry.
- `COMMERCE_CHECKOUT_CONFIRMED=true` and `MERCHANT_FEEDS_ENABLED=true` in an approved deployment. Both feed routes return 503 until prerequisites are satisfied, never a misleading empty successful feed.
- Individual GTIN/manufacturer part-number evidence and actual made-to-order availability dates where required. Current exporter excludes made-to-order offers rather than inventing a date; it does not claim a generated catalogue SKU is a verified manufacturer part number. Review identifier diagnostics before connecting.

## Setup without production side effects

All added flags default off. `.env.example` documents values. No build or startup task sends notifications, changes accounts, or submits feeds.

1. Provide `CATALOG_PUBLISHABLE_KEY` and optional backend URL in the deployment environment through the secret manager. A public store key is sufficient; do not supply a rewards/admin key.
2. Google: verify `sofacet.com` as a domain property via DNS or provide a URL-prefix verification value as `GOOGLE_SITE_VERIFICATION`. Never invent a verification token. Once approved/live, submit `https://sofacet.com/sitemap.xml` in Search Console or run `node scripts/submit-google-sitemap.mjs --submit` with a scoped OAuth token (`webmasters` scope). Without `--submit` the script only displays the intended property/URL.
3. Bing: verify/import the same site in Bing Webmaster Tools, provide `BING_SITE_VERIFICATION` if using meta verification, and register the same sitemap. Merchant Center verification is separate from Webmaster verification.
4. IndexNow: create an 8–128 character key in the secret manager; set `INDEXNOW_KEY`, a separate long `INDEXING_ADMIN_SECRET`, and only enable `INDEXNOW_SUBMISSIONS_ENABLED` after the key file and sitemap are live. The key file is public verification material; the admin secret stays private. `node scripts/submit-indexnow.mjs /private/urls.json` is a dry run; `--submit` explicitly sends. Alternatively POST `{"urls":["https://sofacet.com/..."]}` to `/api/indexing/notify` with `x-indexing-secret` in a header. Never put secrets in URLs. Builds and startup do not send. Schedule/change notifications require an approved operational trigger; no production scheduler was created.
5. Google/Microsoft Merchant Center: register scheduled fetch feeds at `https://sofacet.com/feeds/google.xml` and `/feeds/bing.xml` respectively only after the merchant prerequisites are met; inspect diagnostics and variant landing pages. Neither account connection has been performed.
6. Inspect bot access using real provider requests/logs/IP verification, not only spoofed user-agent curl. An HTTP request with GPTBot's name confirms content availability, not access from the actual bot IP network. Do not disable WAF protections broadly.

## Validation and review

See `ai-search-catalog-audit.json` for the read-only real-catalogue audit. Synthetic data in automated tests is explicitly fixture data and is never published.

Run `npm run build:search`, `npm run test:search`, and the existing full `node --test --test-concurrency=1 tests/*.test.mjs` under Node 24+. Run `npm run build` first to materialize the LFS movie before the media-delivery byte-index tests. Browser checks: `node scripts/browser-search-smoke.mjs` with local Playwright (`SOFACET_PLAYWRIGHT_PATH` if needed) and optional `SOFACET_SCREENSHOT_DIR`; desktop/mobile and JavaScript-disabled views use a local fixture rewards service. No real OTP is sent.

Regression scope includes login/OTP limits, reward-credit idempotency, game verification, leaderboard, existing metadata, routes and media delivery. The PR must not merge/deploy automatically. After the owner approves deployment, validate Rich Results, URL Inspection, live canonical/robots, actual bot access, feed diagnostics and balances with a consenting test account. Search inclusion is never guaranteed by markup or submission.

## Primary documentation

- https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
- https://developers.openai.com/api/docs/bots
- https://www.indexnow.org/documentation
- https://developers.google.com/webmaster-tools/v1/sitemaps/submit
- https://support.google.com/merchants/answer/12631822
- https://help.ads.microsoft.com/apex/index/3/en/60048

## Results for this PR (8 December 2026)

- Production build: passed, including LFS video SHA-256 verification and the new pre-render build.
- Full existing + added regression suite: **815 passed, 0 failed**. The initial run had one media failure on an unmaterialized LFS pointer; the successful run was after the build restored real movie bytes.
- Final focused suite after content-module/canonical refinements: **17 passed, 0 failed**.
- Chromium desktop 1440×1000 / mobile 390×844, with and without JavaScript: passed. Also exercised live catalogue reads/product rendering locally. No real OTP, production reward write or account mutation.
- Read-only catalogue audit: **310 products**, six collections, **6,054 priced variants**, **83 enquiry-only** pieces without offers. Zero exposed individual certificate/report numbers; 18 pieces lack diamond-weight metadata.
- Runtime HTML and bot-user-agent HTTP assertions, response status, ETag, sitemap, schema escaping and prerequisite tests passed.
- Impeccable detector reported inherited About lightbox/typography warnings; no new reading-page warning was reported. Browser screenshots were inspected for the new reading layouts. The dynamic lightbox image remains intentional and existing typography is preserved.
- `git diff --check`: passed.

No Google Rich Results live URL check, indexing submission, Merchant Center account connection, real vendor-IP crawl or production manual OTP/coin-balance test is claimed. Readiness script reports the outstanding dependencies rather than marking them complete.

## Content clarification applied

The owner authorized reuse of existing approved brand/collection/product content, factual catalogue-based FAQs, and explicitly marked review placeholders. Re-audited the production repository: `terms.html`, `privacy.html`, `faq-source/src/questions.js`, `llms.txt` and README contain game/privacy/rewards rules, not approved jewellery sales policies. No draft storefront policy wording was promoted. Three catalogue-based procedural questions were added; unanswered policy questions appear only in local review mode and never in FAQ schema.

Exact missing sections are listed per policy in `content/search-content.json` (`missing_content`). Journal still needs actual articles, authors, dates and approved imagery; press needs its approved contact/kit and any real coverage URLs. No invented coverage, dates or authors. The owner has deferred shop-domain and Google/Bing/Merchant account details; all existing submission/feed activation gates remain disabled and no credentials are requested in this update.

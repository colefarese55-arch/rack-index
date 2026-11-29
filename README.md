# RACK INDEX v0.3 — sourcing research workbench

A deployment starter for a resale sourcing research product. It is **not a live hosted service** until the owner configures a Soldgraph API key and deploys it.

## v0.3 hardening
- Sends a unique `Idempotency-Key` on each new marketplace search, allowing safe retries of that same request.
- Retries transient network/429/5xx failures conservatively, respects `Retry-After`, and avoids hammering quota-exhausted or daily-limited sources.
- Uses only the provider's returned `poll_url`; validates that the polling origin is `https://api.soldgraph.com` before forwarding the private bearer key.
- Uses bounded long-polling so a stuck provider job does not loop indefinitely in the serverless function.
- Sanitizes listing and image URLs to HTTP(S) only before they reach the browser.
- Adds per-source sample counts and sample-size labels; labels are explicitly not a valuation guarantee.
- Raises the eBay sold page request to the documented maximum of 200 rows.
- Expands automated tests to cover idempotency, source evidence separation, unsafe polling URLs, unsafe listing links, and sample-size output.

## Evidence model
- eBay sold displayed price; rows with `best_offer_accepted=true` are excluded from the working median.
- Mercari sold-out displayed price; may differ from the buyer-paid amount.
- Poshmark sold-out displayed price is the seller's ask, not the final transaction price.
- Active listings are seller asking prices, not realized sales.
- Source medians are kept separate. Only USD rows contribute to the displayed USD summaries.
- Each result is one marketplace page, not complete market history. Query relevance and item comparability still require human review.

## Deploy
1. Create a private GitHub repository and upload this folder.
2. Import the repository into Vercel.
3. Create a Soldgraph account and API key. Save the key once; the provider displays it only at creation.
4. Add `SOLDGRAPH_KEY` as a Vercel server-side environment variable. Never put it in `public/`, client JS, or Git.
5. Deploy. The UI is served from `public/index.html`; API route is `/api/search`.
6. Test one narrow, exact item query. Inspect the source rows and open the original marketplace listings before making a buy decision.
7. Do not launch publicly or charge users until authentication, per-user quotas, privacy/terms, monitoring, support and a real payment flow exist.

## Local test
- Node 20+
- `npm install`
- `npm test`
- Install Vercel CLI (`npm i -g vercel`)
- Set `SOLDGRAPH_KEY` in your shell or `.env.local` (never commit the file)
- `vercel dev`

## Provider limits and costs — verify before live testing
The provider documentation currently lists 60 API calls/minute/account, including job polls; a free account starts with 100 one-time requests. Completed searches cost requests; job polls and failed searches do not. Marketplace limits and pending-job caps also apply. Keep the number of selected sources low during testing and check the provider dashboard. A 200-row eBay page is still one search request. Plans, prices, free allowances and marketplace coverage can change.

## Legal/data note
The provider terms permit use of API output in a product/analysis within their terms, but prohibit reselling raw API access without written permission. Marketplace and third-party terms may also apply. Review current terms before commercial launch. RACK INDEX is independent and is not affiliated with marketplaces or the data provider.

## Product integrity
Never call seller asking prices verified sold prices. Never call a marketplace marked-sold asking price the final sale price. Never claim authenticity, exact comparability, sell-through, liquidity, or guaranteed profit. Sample-size labels describe count only, not market confidence. Preserve source labels and listing links.

# RACK INDEX — Evidence & Valuation Rules

## Evidence classes (never merge)
1. **eBay sold displayed price** — sold-out listings. If `best_offer_accepted=true`, displayed amount is the ask, not the accepted amount; exclude it from the working median.
2. **Mercari sold-out displayed price** — sold-out listing, but displayed price can differ from buyer-paid amount after an offer. Directional evidence only.
3. **Poshmark sold-out displayed price** — seller's displayed ask at sold-out state; not the buyer-paid amount. Never label it realized sale price.
4. **Active listing asking price** — seller's current ask. Competitive supply context only, not realized value.

## Comparable selection
Review exact model/style, size, material, era/season, design variation, condition, repairs, alterations, missing parts, authenticity evidence, provenance, currency, shipping and listing date. A shared brand name or broad keyword is not enough to establish a comparable.

## Sample-size language
- 0 priced rows: **No evidence returned**.
- 1–4 priced rows: **Insufficient sample**.
- 5–9 priced rows: **Very low sample**.
- 10+ priced rows: **Limited sample**.

These labels describe count only. They are not statistical confidence intervals, a guarantee of relevance, a sell-through estimate, or an appraisal. Always inspect the individual listings. A page may omit relevant sales and include irrelevant variants.

## Conservative price guidance
Prefer exact model and size matches. Display sample count and collection date. Never combine asking prices with sold displayed prices. Never imply a page is full market history. Use p25–p75 only when the provider supplies a valid summary and the query has been manually checked for relevance. Do not infer sell-through or liquidity from one page.

## Economics
Net profit estimate = expected sale price × (1 − percentage fees) − acquisition cost − shipping − prep − other direct costs.
Maximum buy price = expected sale price × (1 − percentage fees) − shipping/prep/other costs − target profit.

For a fully loaded model, separately subtract labor and allocate return/cleaning costs. Tax treatment and income tax are outside this calculator. The current calculator is a scenario tool, not a prediction.

## Safety and integrity
RACK INDEX is not an authentication service, appraisal, investment adviser, or guarantee of profit. Users must independently inspect goods and verify authenticity. Provider data may be incomplete, inaccurate, delayed, or changed. Keep source labels and original links visible. Only allow HTTP(S) listing links in the interface.

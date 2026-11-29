import { randomUUID } from "node:crypto";

const API_ORIGIN = "https://api.soldgraph.com";
const API_V1 = `${API_ORIGIN}/v1`;
const SOURCES = {
  ebay_sold:       { path: "/ebay/sold",        label: "eBay sold",        evidence: "sold_displayed_price",   group: "sold" },
  ebay_active:     { path: "/ebay/listings",    label: "eBay active",      evidence: "asking_price",           group: "active" },
  mercari_sold:    { path: "/mercari/sold",     label: "Mercari sold-out", evidence: "sold_displayed_price",   group: "sold_caveated" },
  mercari_active:  { path: "/mercari/listings", label: "Mercari active",   evidence: "asking_price",           group: "active" },
  poshmark_sold:   { path: "/poshmark/sold",    label: "Poshmark sold-out",evidence: "asking_price_not_final", group: "sold_caveated" },
  poshmark_active: { path: "/poshmark/listings",label: "Poshmark active",  evidence: "asking_price",           group: "active" },
  depop_active:    { path: "/depop/listings",   label: "Depop active",     evidence: "asking_price",           group: "active" },
  whatnot_active:  { path: "/whatnot/listings", label: "Whatnot active",   evidence: "asking_price",           group: "active" },
  vinted_active:   { path: "/vinted/listings",  label: "Vinted active",    evidence: "asking_price",           group: "active" }
};
const ALLOWED_COUNTRIES = new Set(["us", "uk", "ca", "au", "de", "fr", "it", "es"]);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function errorMessage(payload, status) {
  return payload?.error?.message || payload?.error?.code || payload?.message || `Provider HTTP ${status}`;
}

async function providerFetch(url, key, { idempotencyKey, retries = 2 } = {}) {
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: "application/json",
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {})
        }
      });
    } catch (error) {
      if (attempt >= retries) throw new Error(`Provider network error: ${error.message}`);
      await sleep(500 * (attempt + 1));
      continue;
    }
    const payload = await response.json().catch(() => ({}));
    if (response.ok || response.status === 202) {
      return { status: response.status, payload, retryAfter: Number(response.headers.get("retry-after") || 0) };
    }
    const code = payload?.error?.code;
    const retryable = response.status === 429 || response.status >= 500;
    const retryAfter = Number(response.headers.get("retry-after") || 0);
    // Daily marketplace limits and long quota waits should be surfaced, not hammered.
    if (!retryable || attempt >= retries || code === "upstream_daily_limit" || code === "quota_exceeded" || retryAfter > 20) {
      throw new Error(`${errorMessage(payload, response.status)}${code ? ` (${code})` : ""}`);
    }
    await sleep(Math.max(retryAfter, 1) * 1000);
  }
}

async function runJob(initialUrl, key) {
  const idempotencyKey = randomUUID();
  let { status, payload } = await providerFetch(initialUrl, key, { idempotencyKey, retries: 2 });
  if (status === 202 || payload.status === "pending") {
    if (!payload.poll_url) throw new Error("Provider returned a pending job without poll_url.");
    const pollUrl = new URL(payload.poll_url, API_ORIGIN);
    // Never allow a provider-supplied poll URL to send the private bearer token off-domain.
    if (pollUrl.origin !== API_ORIGIN) throw new Error("Provider returned an invalid polling URL.");
    pollUrl.searchParams.set("wait", "20");
    // Long-poll twice at most to stay within the serverless execution window.
    for (let attempt = 0; attempt < 2; attempt++) {
      const next = await providerFetch(pollUrl.toString(), key, { retries: 1 });
      payload = next.payload;
      if (payload.status === "complete" || payload.result) break;
      if (payload.status === "failed") throw new Error(errorMessage(payload, next.status));
      if (payload.status !== "pending") break;
    }
  }
  if (payload.status === "failed") throw new Error(errorMessage(payload, status));
  if (!payload.result) throw new Error("Search is still processing. Retry shortly; the provider job may still be running.");
  return payload;
}

function safeHttpUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.toString() : null;
  } catch { return null; }
}

function normalizeRow(row, source, currencyFallback) {
  const priceObj = row.displayed_price;
  const rawPrice = priceObj && typeof priceObj === "object" ? priceObj.amount : null;
  const price = rawPrice !== null && rawPrice !== undefined && Number.isFinite(Number(rawPrice)) ? Number(rawPrice) : null;
  const currency = priceObj && typeof priceObj === "object" ? priceObj.currency : currencyFallback;
  return {
    source: source.label, evidence: source.evidence,
    title: typeof row.title === "string" ? row.title.slice(0, 300) : null,
    price, currency: currency || null,
    condition: row.condition || null, brand: row.brand || null, size: row.size || null,
    sold_date: row.sold_date || null, sold_date_text: row.sold_date_text || null,
    shipping: row.displayed_shipping?.amount ?? null,
    shipping_currency: row.displayed_shipping?.currency ?? null,
    best_offer_accepted: row.best_offer_accepted ?? null,
    link: safeHttpUrl(row.link), image: safeHttpUrl(row.image), id: row.id || null
  };
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function confidence(count) {
  if (count >= 10) return "limited_sample";
  if (count >= 5) return "very_low_sample";
  if (count > 0) return "insufficient_sample";
  return "no_evidence";
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const key = process.env.const key = process.env.SOLDGRAPH_API_KEY || process.env.SOLDGRAPH_KEY;;
  if (!key) return res.status(503).json({ error: "Live data is not configured yet.", setup: "Add SOLDGRAPH_KEY as a server-side environment variable. Never expose it in browser code." });

  const q = String(req.query.q || "").trim().replace(/\s+/g, " ").slice(0, 200);
  if (q.length < 3) return res.status(400).json({ error: "Search must be 3–200 characters." });
  const requested = [...new Set(String(req.query.sources || "ebay_sold,mercari_sold,poshmark_sold,ebay_active")
    .split(",").filter(name => Object.hasOwn(SOURCES, name)))].slice(0, 6);
  if (!requested.length) return res.status(400).json({ error: "Choose at least one supported source." });
  const countryInput = String(req.query.country || "us").toLowerCase();
  const country = ALLOWED_COUNTRIES.has(countryInput) ? countryInput : "us";

  function countryForSource(name) {
    if (name.startsWith("mercari_")) return "us";
    if (name.startsWith("ebay_")) return country;
    if (name.startsWith("poshmark_") || name === "whatnot_active") return ["us", "ca"].includes(country) ? country : "us";
    if (name === "depop_active") return ["us", "uk", "au", "ca"].includes(country) ? country : "us";
    if (name === "vinted_active") return country;
    return "us";
  }

  const settled = await Promise.allSettled(requested.map(async name => {
    const cfg = SOURCES[name];
    const sourceCountry = countryForSource(name);
    const url = new URL(API_V1 + cfg.path);
    url.searchParams.set("q", q);
    url.searchParams.set("country", sourceCountry);
    url.searchParams.set("page", "1");
    if (name === "ebay_sold") {
      url.searchParams.set("count", "200");
      url.searchParams.set("sort", "recently_sold");
      url.searchParams.set("item_location", "domestic");
    }
    if (name === "ebay_active") url.searchParams.set("count", "60");
    if (name === "mercari_sold") {
      url.searchParams.set("count", "100");
      url.searchParams.set("sort", "recently_sold");
    }
    const job = await runJob(url.toString(), key);
    const result = job.result;
    const fallbackCurrency = result.summary?.currency || (sourceCountry === "us" ? "USD" : null);
    const rows = Array.isArray(result.data) ? result.data.map(row => normalizeRow(row, cfg, fallbackCurrency)) : [];
    return {
      key: name, label: cfg.label, group: cfg.group, evidence: cfg.evidence,
      country: result.country || sourceCountry, currency: result.summary?.currency || null,
      collected_at: result.collected_at || null, reported_total: result.reported_total ?? result.count ?? null,
      completeness: result.completeness || "provider_page_only",
      summary: result.summary || null, field_notes: result.field_notes || null, rows
    };
  }));

  const sources = settled.map((item, index) => item.status === "fulfilled" ? item.value : {
    key: requested[index], label: SOURCES[requested[index]].label,
    error: item.reason?.message || "Search failed", rows: []
  });
  const rows = sources.flatMap(source => source.rows || []);
  const ebay = rows.filter(row => row.source === "eBay sold" && row.price !== null && row.currency === "USD" && row.best_offer_accepted !== true);
  const mercari = rows.filter(row => row.source === "Mercari sold-out" && row.price !== null && row.currency === "USD");
  const poshmark = rows.filter(row => row.source === "Poshmark sold-out" && row.price !== null && row.currency === "USD");
  const evidence = (values) => ({ median_usd: median(values.map(row => row.price)), count: values.length, confidence: confidence(values.length) });

  return res.status(200).json({
    query: q, generated_at: new Date().toISOString(), sources,
    decision_data: {
      ebay_sold_displayed_price: evidence(ebay),
      mercari_sold_out_displayed_price: evidence(mercari),
      poshmark_sold_out_asking_price: evidence(poshmark)
    },
    interpretation: "These are listing prices, not guaranteed buyer-paid amounts. eBay accepted-offer rows are excluded from its working median. Mercari displayed prices can differ from accepted-offer amounts. Poshmark sold-out listings retain seller asking prices, not final transaction prices. Never combine these source groups into one median.",
    limitations: [
      "Each source result is one marketplace page, not complete market history.",
      "Search terms can return non-identical models, sizes, conditions, or variants.",
      "Only USD rows are included in the displayed-price summaries; source currencies remain visible in the evidence table.",
      "No authentication, authenticity, or condition verification is performed.",
      "Provider data can be incomplete, stale, or incorrect.",
      "A small sample is not a reliable valuation. Confidence labels describe sample size only, not market certainty."
    ]
  });
}

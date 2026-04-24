import "dotenv/config";

/**
 * QuoteHunter Agent — the autonomous heart.
 *
 * Flow: LLM brainstorm candidate URLs → TinyFish scrape (parallel) → normalize → Senso cited.md publish.
 * Redis cache in front; x402 gating at API layer. 4 sponsor tools per run.
 */

import { z } from "zod";
import type { QuoteRequest, QuoteSheet, SupplierQuote } from "./types.js";
import { tinyfishScrape } from "./integrations/tinyfish.js";
import { publishToCitedMd } from "./integrations/senso.js";
import { cacheGet, cacheSet, closeRedis } from "./integrations/redis.js";

const CandidateSchema = z.object({
  candidates: z.array(z.object({
    supplier: z.string(),
    url: z.string().url(),
    reason: z.string(),
  })).min(3).max(6),
});

async function llmBrainstormViaOpenAI(prompt: string): Promise<string | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  try {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
        max_tokens: 600,
      }),
    });
    if (!r.ok) {
      console.warn(`[agent] openai ${r.status}: ${await r.text()}`);
      return null;
    }
    const data: any = await r.json();
    return data.choices?.[0]?.message?.content ?? null;
  } catch (e: any) {
    console.warn("[agent] openai exception:", e.message);
    return null;
  }
}

async function brainstormCandidateUrls(req: QuoteRequest): Promise<Array<{ supplier: string; url: string; reason: string }>> {
  const prompt = `You are a sourcing expert. For the material spec below, propose EXACTLY 3 real supplier/distributor web pages most likely to list a live quote OR a product detail page that an agent can scrape.

Material: ${req.material}
Region: ${req.region ?? "North America"}
Volume: ${req.volume ?? "industrial"}

CRITICAL requirements:
- Browser agents struggle with: Grainger, Amazon, Walmart, Target (aggressive CAPTCHA/bot detection). AVOID these.
- Browser agents SUCCEED on B2B marketplaces: Alibaba, GlobalSources, Made-in-China, TradeIndia, IndiaMART, Europages, ThomasNet directory listings (not search).
- Prefer search URLs on these B2B marketplaces that return a product listing grid.
- Each candidate MUST be a URL pattern like https://www.alibaba.com/trade/search?SearchText=<encoded-material>
- Return JSON ONLY with exactly 3 candidates in this shape (no prose):
{
  "candidates": [
    {"supplier": "short name", "url": "full https URL", "reason": "one sentence"}
  ]
}`;

  const raw = await llmBrainstormViaOpenAI(prompt);
  if (raw) {
    try {
      const parsed = CandidateSchema.parse(JSON.parse(raw));
      return parsed.candidates;
    } catch (e: any) {
      console.warn("[agent] candidate parse failed:", e.message);
    }
  }
  return fallbackCandidates(req);
}

function fallbackCandidates(req: QuoteRequest): Array<{ supplier: string; url: string; reason: string }> {
  const q = encodeURIComponent(req.material);
  // Cap at 3 to respect TinyFish free-tier 2-agent concurrency.
  // Bot-friendly B2B marketplaces only (Grainger/Amazon CAPTCHA-block agents).
  return [
    { supplier: "Alibaba", url: `https://www.alibaba.com/trade/search?SearchText=${q}`, reason: "Global B2B marketplace, agent-friendly" },
    { supplier: "GlobalSources", url: `https://www.globalsources.com/searchItems.action?searchType=products&words=${q}`, reason: "Asia-Pacific B2B marketplace" },
    { supplier: "Made-in-China", url: `https://www.made-in-china.com/products-search/hot-china-products/${q}.html`, reason: "China-direct B2B marketplace" },
  ];
}

function cacheKey(req: QuoteRequest): string {
  const norm = (s?: string) => (s ?? "").trim().toLowerCase().replace(/\s+/g, "-");
  return `lookup:${norm(req.material)}:${norm(req.region)}:${norm(req.volume)}`;
}

export async function runQuoteAgent(req: QuoteRequest): Promise<QuoteSheet> {
  const t0 = Date.now();

  // Redis cache check — 6h TTL. Instant repeat lookups = demo gold.
  const key = cacheKey(req);
  const cached = await cacheGet<QuoteSheet>(key);
  if (cached) {
    console.log(`[agent] CACHE HIT ${key} · ${Date.now() - t0}ms`);
    return { ...cached, cached: true };
  }
  console.log(`[agent] cache miss, fresh hunt for: ${key}`);

  // Cap at 3 candidates — TinyFish free tier = 2 concurrent agents. 3 sequential-ish pairs vs 5 with visible queueing.
  const candidates = (await brainstormCandidateUrls(req)).slice(0, 3);
  console.log(`[agent] ${candidates.length} candidate URLs for "${req.material}"`);

  const results = await Promise.all(
    candidates.map(c =>
      tinyfishScrape({
        url: c.url,
        material: req.material,
        region: req.region,
        volume: req.volume,
      }).catch(e => {
        console.error(`[agent] scrape failed ${c.url}:`, e.message);
        return null;
      })
    )
  );

  // Keep ALL scrape results — even request-quote-only ones are provenance.
  const quotes: SupplierQuote[] = results.filter((r): r is SupplierQuote => r !== null);
  const pricedQuotes = quotes.filter(q => q.price > 0);

  const bestQuote = pricedQuotes.length
    ? pricedQuotes.reduce((lo, q) => (q.price < lo.price ? q : lo))
    : undefined;

  const summary = buildSummary(req, quotes, bestQuote);
  const generatedAt = new Date().toISOString();

  const sheet: QuoteSheet = {
    request: req,
    quotes,
    bestQuote,
    summary,
    generatedAt,
  };

  const { url: citedMdUrl, contentId: citedMdId } = await publishToCitedMd(sheet);
  if (citedMdUrl) sheet.citedMdUrl = citedMdUrl;
  if (citedMdId) sheet.citedMdId = citedMdId;

  // Cache the completed sheet for 6h — next identical lookup is instant.
  await cacheSet(key, sheet);

  console.log(`[agent] done in ${Date.now() - t0}ms · ${quotes.length} quotes · cited.md=${citedMdUrl ?? "skipped"} · cached`);
  return sheet;
}

function buildSummary(req: QuoteRequest, quotes: SupplierQuote[], best?: SupplierQuote): string {
  if (!quotes.length) {
    return `No live quotes found for "${req.material}". Most candidate pages gated (request-quote-only) or 404. Fallback to manual sourcing.`;
  }
  if (!best) {
    return `Scraped ${quotes.length} supplier pages for "${req.material}" — all listed as request-quote-only. See sources below for contact paths.`;
  }
  const prices = quotes.filter(q => q.price > 0).map(q => q.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const spread = max > 0 ? (((max - min) / max) * 100).toFixed(1) : "0";
  return `${quotes.length} quotes hunted for "${req.material}". Price spread **${spread}%** between low (${best.supplier} @ ${best.currency} ${best.price} ${best.priceUnit}) and high. At volume ${req.volume ?? "industrial"}, sourcing from ${best.supplier} represents the arbitrage window.`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    const req = {
      material: process.argv[2] ?? "aluminum cans 355mL",
      region: process.argv[3] ?? "North America",
      volume: process.argv[4] ?? "40 truckloads",
      urgency: "standard" as const,
    };
    console.log("[cli] running agent for:", req);
    const sheet = await runQuoteAgent(req);
    console.log(JSON.stringify(sheet, null, 2));
    await closeRedis();
    process.exit(0);
  })();
}

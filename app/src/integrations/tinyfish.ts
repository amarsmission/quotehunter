/**
 * TinyFish — browser-agent scraping integration.
 * Canonical call pattern borrowed from the official lego-hunter cookbook:
 *   https://github.com/tinyfish-io/tinyfish-cookbook/tree/main/lego-hunter
 *
 * Auth: X-API-Key header.
 * Endpoint: POST https://agent.tinyfish.ai/v1/automation/run (sync — simpler for hackathon demo)
 * Body: { url, goal, browser_profile: 'lite' }
 *
 * Strategy: ask for JSON in the natural-language `goal`, then best-effort parse
 * from the agent's final text output. Avoids the 403 FORBIDDEN feature-gate
 * on output_schema and matches what lego-hunter ships.
 *
 * Free tier: 500 credits, 2 concurrent agents, 15-min session cap.
 */

import type { SupplierQuote } from "../types.js";

const TF_BASE = "https://agent.tinyfish.ai/v1/automation/run";

export interface TinyFishScrapeInput {
  url: string;
  material: string;
  region?: string;
  volume?: string;
}

export async function tinyfishScrape(input: TinyFishScrapeInput): Promise<SupplierQuote | null> {
  const apiKey = process.env.TINYFISH_API_KEY;
  if (!apiKey) {
    console.warn("[tinyfish] no API key — stub result");
    return stubQuote(input);
  }

  const goal = [
    `You are searching ${new URL(input.url).hostname} for a live price on: ${input.material}.`,
    input.region ? `Delivery region: ${input.region}.` : "",
    input.volume ? `Order volume: ${input.volume}.` : "",
    `Navigate the page, find the closest matching product, and extract structured pricing.`,
    ``,
    `Return a single JSON object with these exact keys (no prose before/after):`,
    `{`,
    `  "supplier": "short human name of the supplier/retailer",`,
    `  "price": <number, unit price. 0 if request-quote-only>,`,
    `  "priceUnit": "e.g. 'per 1000 units', 'per kg'",`,
    `  "currency": "USD | CAD | EUR | CNY",`,
    `  "moq": "minimum order quantity if stated, else null",`,
    `  "leadTimeDays": <number or null>,`,
    `  "lastUpdated": "ISO date if page shows one, else null",`,
    `  "productUrl": "direct product URL if better than the search URL",`,
    `  "notes": "short note, e.g. 'request-quote-only' or 'bulk discount available'"`,
    `}`,
  ].filter(Boolean).join("\n");

  try {
    const res = await fetch(TF_BASE, {
      method: "POST",
      headers: {
        "X-API-Key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        url: input.url,
        goal,
        browser_profile: "lite",
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      console.error(`[tinyfish] ${res.status} for ${input.url}: ${txt.slice(0, 200)}`);
      return null;
    }
    const raw: any = await res.json();

    // TinyFish responses vary by version; try known shapes
    const rawOutput: any =
      raw.output
      ?? raw.result
      ?? raw.result_json
      ?? (typeof raw.final_answer === "string" ? extractJson(raw.final_answer) : null)
      ?? raw;

    const parsed = typeof rawOutput === "string" ? extractJson(rawOutput) : rawOutput;
    if (!parsed || typeof parsed !== "object") {
      console.warn(`[tinyfish] unparseable response for ${input.url}`);
      return null;
    }

    return {
      supplier: parsed.supplier ?? new URL(input.url).hostname,
      sourceUrl: parsed.productUrl ?? input.url,
      price: typeof parsed.price === "number" ? parsed.price : 0,
      priceUnit: parsed.priceUnit ?? "unknown",
      currency: parsed.currency ?? "USD",
      moq: parsed.moq ?? undefined,
      leadTimeDays: typeof parsed.leadTimeDays === "number" ? parsed.leadTimeDays : undefined,
      lastUpdated: parsed.lastUpdated ?? undefined,
      notes: parsed.notes ?? undefined,
      scrapedAt: new Date().toISOString(),
    };
  } catch (e: any) {
    console.error(`[tinyfish] exception for ${input.url}:`, e.message ?? e);
    return null;
  }
}

function extractJson(text: string): any | null {
  if (!text) return null;
  // Strip markdown code fences if present
  const cleaned = text.replace(/```(?:json)?/g, "").replace(/```/g, "").trim();
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first === -1 || last === -1 || last <= first) return null;
  try {
    return JSON.parse(cleaned.slice(first, last + 1));
  } catch {
    return null;
  }
}

function stubQuote(input: TinyFishScrapeInput): SupplierQuote {
  const host = new URL(input.url).hostname;
  const seed = [...host].reduce((a, c) => a + c.charCodeAt(0), 0);
  const basePrice = 100 + (seed % 40);
  return {
    supplier: host.replace(/^www\./, "").split(".")[0],
    sourceUrl: input.url,
    price: Math.round(basePrice * 100) / 100,
    priceUnit: "per 1000 units",
    currency: "USD",
    moq: "10,000 units",
    leadTimeDays: 7 + (seed % 14),
    lastUpdated: new Date(Date.now() - (seed % 72) * 3600_000).toISOString(),
    notes: "STUB — TinyFish not yet wired",
    scrapedAt: new Date().toISOString(),
  };
}

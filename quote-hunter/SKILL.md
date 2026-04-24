---
name: quote-hunter
description: Autonomous agent skill that hunts live supplier quotes on the open web for a given material spec. Orchestrates a browser agent to scrape real distributor/marketplace pages, normalizes prices, ingests cited results into the customer's company knowledge base, and caches lookups for fast repeats. Use when an agent or user needs grounded, cited, real-time supplier pricing for industrial materials, packaging, ingredients, or commodities. Output format is a JSON QuoteSheet with a KB URL to the ingested artifact.
license: MIT
compatibility:
  - openclaw
  - shipables
metadata:
  author: Elevated Signals
  category: sourcing
  tools_used:
    - tinyfish
    - senso
    - redis
---

# quote-hunter

Autonomous supplier-quote agent for regulated and industrial manufacturers. Type a material spec, the agent brainstorms 3 real supplier URLs, scrapes them live via browser automation, and returns a cited quote sheet that also lands in your company KB for permanent reference.

## When to use

- You're buying an industrial input (packaging, metals, ingredients, chemicals, components) and need a quick live market read before a negotiation.
- You need attributed, source-cited pricing that can be shown to finance or a customer without "trust me" claims.
- You're an upstream agent that needs fresh supplier context to plan a procurement workflow.

## How it works

1. LLM brainstorms 3 plausible supplier/distributor URLs for the material + region (biased toward B2B marketplaces that allow agent access — Alibaba, GlobalSources, Made-in-China)
2. TinyFish agent API navigates each URL and extracts structured price data in parallel
3. Prices are normalized to a common unit basis; volume math is inferred where possible
4. Senso ingests the cited quote sheet into the org's knowledge base with full source provenance
5. Redis caches results for 6h so repeat queries are instant and free

## Inputs

```json
{
  "material": "aluminum cans 355mL",
  "region": "North America",          // optional
  "volume": "40 truckloads",          // optional
  "urgency": "standard"                // or "rush"
}
```

## Outputs

A `QuoteSheet` — see `app/src/types.ts` for the Zod schema. Key fields:

- `quotes[]` — each with supplier, price, unit, MOQ, lead time, source URL, scrape timestamp
- `bestQuote` — lowest-price match
- `summary` — human-readable price-spread narrative
- `citedMdUrl` — direct link to the ingested KB node

## Sponsor tool stack

| Tool | Role | Required env |
|---|---|---|
| TinyFish | Browser agent that scrapes supplier pages | `TINYFISH_API_KEY` |
| Senso | Ingests cited quote sheet into company KB | `SENSO_API_KEY` |
| Redis | 6h quote cache | `REDIS_URL` |

## License

MIT. Ship to Prod 2026 Hackathon entry by Elevated Signals.

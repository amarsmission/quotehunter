# QuoteHunter 🎯

**Ship to Prod Hackathon — Apr 24, 2026, 11am–4:30pm PT**

Autonomous agent that hunts supplier quotes on the open web for regulated manufacturers and beverage brands. Every lookup is cited to source and ingested into the customer's company knowledge base so sourcing intelligence compounds over time.

## Problem

A brewery buyer needs to know: *what should I pay for 355mL aluminum cans, North America, 40-truckload order, this week?*

Today they: email 5 distributors, wait days, compile a spreadsheet, miss the price window.

## Solution

Type a material spec. Agent brainstorms 3 plausible supplier URLs, scrapes them live in parallel via browser automation, normalizes units & currencies, and delivers a cited quote sheet that also lands in your company KB for permanent reference.

## Sponsor tools used

1. **TinyFish** — browser automation for real supplier-portal scraping (live price, MOQ, lead time)
2. **Senso** — ingests every cited quote sheet into the org's knowledge base; feeds cited.md
3. **Redis** — 6h quote cache; repeat lookups are instant and free

Plus **Shipables.dev** — skill published at `quote-hunter/` for public discovery.

## Architecture

```
  User → Landing page
       → Quote Agent
         ├─ OpenAI brainstorms 3 supplier URLs (biased to B2B marketplaces that allow agents)
         ├─ TinyFish scrapes 3 in parallel → { supplier, price, MOQ, lead_time, source_url }
         ├─ LLM normalizer + volume-math inference
         └─ Redis cache write (6h TTL)
       → Senso → KB ingest with full provenance → cited.md
       → User downloads signed, cited quote sheet
```

## Post-hackathon ES play

Plugs straight into **MDIP** as the autonomous quote engine — the canonical "cash hiding in your data" thesis as an agent. Every MDIP customer + every beverage / cannabis / advanced-materials brand is a buyer.

## Status

**Build started:** 19:02 UTC / 12:02 PM PT (Apr 24)  
**Submission deadline:** 23:30 UTC / 4:30 PM PT (Apr 24)

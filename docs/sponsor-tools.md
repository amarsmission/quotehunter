# Sponsor tools integration brief (Node/TypeScript)

Generated 2026-04-24. Terse, paste-ready notes for hackathon wiring.

## 1) Senso / cited.md

**Use case for us:** publish/serve our quote-hunter findings as citable, attributed context on `cited.md/<handle>/<slug>`.

**Docs / URLs**
- cited.md overview: https://www.senso.ai/cited-md
- Hello world: https://docs.senso.ai/docs/hello-world
- API intro (search-indexed; direct fetch may require sign-in): https://docs.senso.ai/api-reference/introduction
- Auth (search-indexed; direct fetch may require sign-in): https://docs.senso.ai/api-reference/authentication

**Auth model**
- REST API appears to use `X-API-Key: <key>`.
- Env: `SENSO_API_KEY`.
- Base URL from examples/search snippets: `https://sdk.senso.ai/api/v1`.
- Docs page says sign in has `$100 free · no credit card`; some API docs redirected/404ed without auth during research.

**Minimum publish-ish payload / schema**
- cited.md overview says Senso coerces entries into structured schema: `title`, `handle`, `slug`, `body`, `tags`, `provenance`.
- Public docs found for Senso focus on ingesting raw sources, querying KB, and generating verified content. No confirmed public `POST /publish-to-cited-md` endpoint found in time.
- Practical fallback: store raw generated citeable content in Senso via raw content endpoint and manually/agent-publish through their onboarding flow.

**Paste-ready TS (best-effort REST raw content create)**
```ts
const SENSO_API = process.env.SENSO_API_URL ?? "https://sdk.senso.ai/api/v1";
const SENSO_API_KEY = process.env.SENSO_API_KEY!;

export async function publishQuoteFindingToSenso(input: {
  title: string;
  handle: string;
  slug: string;
  body: string;
  tags?: string[];
  provenance: Array<{ url: string; quote?: string; retrievedAt: string }>;
}) {
  // Endpoint shape is inferred from indexed Senso examples for raw content.
  // Verify exact path in signed-in docs before final demo.
  const res = await fetch(`${SENSO_API}/content/raw`, {
    method: "POST",
    headers: {
      "X-API-Key": SENSO_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      title: input.title,
      text: input.body,
      metadata: {
        cited_md: {
          handle: input.handle,
          slug: input.slug,
          tags: input.tags ?? [],
          provenance: input.provenance,
        },
      },
    }),
  });
  if (!res.ok) throw new Error(`Senso ${res.status}: ${await res.text()}`);
  return res.json();
}
```

**How cited.md renders citations**
- Senso persists entries and serves `cited.md/<handle>/<slug>` as human-readable HTML plus agent-native payload: structured markdown + JSON metadata.
- Authorship/handle stays attached; content is verified/attributed and can be paid per fetch via rails like x402/CDP/MPP.

**Gotchas**
- API docs are partially gated/require sign-in; verify endpoint names live.
- cited.md page describes partner rails as active/emerging; don’t assume monetization is automatic unless x402 middleware is wired.
- No JS/TS SDK package was confirmed from public pages; REST snippets exist.

---

## 2) TinyFish

**Use case for us:** given a source URL, render/automate browser extraction and return structured quote candidates.

**Docs / URLs**
- Docs index: https://docs.tinyfish.ai
- Agent API: https://docs.tinyfish.ai/agent-api
- Agent reference: https://docs.tinyfish.ai/agent-api/reference
- Fetch API: https://docs.tinyfish.ai/fetch-api
- Structured output: https://docs.tinyfish.ai/key-concepts/structured-output
- Auth: https://docs.tinyfish.ai/authentication
- Pricing: https://www.tinyfish.ai/pricing

**Auth model**
- REST: `X-API-Key` header.
- SDK reads `TINYFISH_API_KEY` automatically.
- API keys at https://agent.tinyfish.ai/api-keys.

**Invocation model**
- SDK: `@tiny-fish/sdk`.
- REST endpoints:
  - Agent sync: `POST https://agent.tinyfish.ai/v1/automation/run`
  - Agent async: `POST https://agent.tinyfish.ai/v1/automation/run-async`
  - Agent SSE: `POST https://agent.tinyfish.ai/v1/automation/run-sse`
  - Fetch known URLs: `POST https://api.fetch.tinyfish.ai`

**Paste-ready TS: URL + extraction schema with Agent API**
```ts
import { TinyFish } from "@tiny-fish/sdk";

const tinyfish = new TinyFish(); // reads TINYFISH_API_KEY

export async function extractQuotesWithTinyFish(url: string) {
  return tinyfish.agent.run({
    url,
    goal: "Extract up to 5 notable direct quotes from this page. Return exact quote text, speaker/author if stated, surrounding context, and source URL.",
    output_schema: {
      type: "object",
      properties: {
        quotes: {
          type: "array",
          maxItems: 5,
          items: {
            type: "object",
            properties: {
              quote: { type: "string" },
              speaker: { type: "string", nullable: true },
              context: { type: "string" },
              url: { type: "string" }
            },
            required: ["quote", "context", "url"]
          }
        }
      },
      required: ["quotes"]
    },
    browser_profile: "lite"
  });
}
```

**Raw REST equivalent**
```ts
const res = await fetch("https://agent.tinyfish.ai/v1/automation/run", {
  method: "POST",
  headers: { "X-API-Key": process.env.TINYFISH_API_KEY!, "Content-Type": "application/json" },
  body: JSON.stringify({ url, goal, output_schema })
});
const run = await res.json();
```

**Pricing / quota**
- Free: 500 credits, no credit card; 2 agent concurrency; Fetch 25/min; Search 5 QPM; Browser concurrency 2; browser session cap 15 min.
- PAYG: `$0.015/credit`; Starter `$15/mo` with 1,650 credits; Pro `$150/mo` with 16,500 credits.

**Gotchas**
- `output_schema` is feature-gated; API returns `403 FORBIDDEN` if unavailable.
- Schema subset only: no `additionalProperties`, `const`, `oneOf`; use `nullable: true`, not union types.
- Sync `/run` cannot be cancelled. Use async/SSE for long tasks.
- Per Fetch API, up to 10 URLs per call; URL-level failures appear in `errors[]` with HTTP 200.

---

## 3) x402 (Coinbase / HTTP 402 payments)

**Use case for us:** merchant endpoint charges `$0.02` per quote lookup. Client agents can pay automatically and retry.

**Docs / URLs**
- Welcome: https://docs.cdp.coinbase.com/x402/welcome
- Seller quickstart: https://docs.cdp.coinbase.com/x402/quickstart-for-sellers
- Buyer quickstart: https://docs.cdp.coinbase.com/x402/quickstart-for-buyers
- Repo / SDK packages: https://github.com/coinbase/x402 and https://github.com/x402-foundation/x402

**Auth / credentials**
- Merchant minimum: receiving wallet address `X402_PAY_TO`.
- Testnet can use facilitator `https://x402.org/facilitator` with no auth.
- Production recommended facilitator: `https://api.cdp.coinbase.com/platform/v2/x402`, requires CDP API keys.
- Buyer client needs funded wallet/private key or CDP server wallet.
- Env for buyer: `EVM_PRIVATE_KEY` (or `CDP_API_KEY_ID`, `CDP_API_KEY_SECRET`, `CDP_WALLET_SECRET`).

**Flow**
1. Client requests paid route.
2. Server returns `402 Payment Required` + `PAYMENT-REQUIRED` header.
3. Client builds payment and retries with `PAYMENT-SIGNATURE`.
4. Server verifies/settles through facilitator and returns data + `PAYMENT-RESPONSE`.

**Paste-ready merchant endpoint (Express, charge $0.02)**
```ts
import express from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { HTTPFacilitatorClient } from "@x402/core/server";

const app = express();
const payTo = process.env.X402_PAY_TO!; // EVM wallet address
const network = process.env.X402_NETWORK ?? "eip155:84532"; // Base Sepolia testnet. Mainnet Base: eip155:8453
const facilitatorUrl = process.env.X402_FACILITATOR_URL ?? "https://x402.org/facilitator";

const facilitatorClient = new HTTPFacilitatorClient({ url: facilitatorUrl });
const server = new x402ResourceServer(facilitatorClient)
  .register(network, new ExactEvmScheme());

app.use(paymentMiddleware({
  "GET /api/lookup": {
    accepts: [{ scheme: "exact", price: "$0.02", network, payTo }],
    description: "Quote Hunter lookup",
    mimeType: "application/json",
  }
}, server));

app.get("/api/lookup", async (req, res) => {
  res.json({ ok: true, quotes: [{ quote: "example", source: String(req.query.url ?? "") }] });
});

app.listen(4021, () => console.log("x402 merchant on :4021"));
```

**Paste-ready paying client (fetch wrapper)**
```ts
import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";

const signer = privateKeyToAccount(process.env.EVM_PRIVATE_KEY as `0x${string}`);
const client = new x402Client();
registerExactEvmScheme(client, { signer });

const fetchWithPayment = wrapFetchWithPayment(fetch, client);
const res = await fetchWithPayment("http://localhost:4021/api/lookup?url=https://example.com");
console.log(await res.json());
```

**Packages**
```bash
npm install @x402/express @x402/core @x402/evm @x402/fetch viem
```

**Gotchas**
- Price must be dollar-prefixed string like `"$0.02"`.
- Testnet needs Base Sepolia ETH for gas + testnet USDC; use CDP faucet.
- CDP facilitator free tier noted as 1,000 tx/month then `$0.001/tx`.
- Route config keys are method+path strings (`"GET /api/*"`, params supported).
- CORS/browser clients may need `PAYMENT-*` headers exposed/allowed if calling directly from frontend; easiest hackathon path is server-to-server.

---

## 4) Redis Cloud / ioredis

**Use case for us:** cache lookup results, dedupe URLs, store job state/rate limits.

**Docs / URLs**
- ioredis guide: https://redis.io/docs/latest/develop/clients/ioredis/
- Free signup: https://redis.io/try-free/ or https://redis.io/cloud/

**Auth model**
- Redis Cloud gives host, port, username (often `default`), password, TLS requirement.
- Use connection string env: `REDIS_URL=rediss://default:<password>@<host>:<port>` for TLS Redis Cloud.

**Paste-ready TS**
```ts
import { Redis } from "ioredis";

export const redis = new Redis(process.env.REDIS_URL!, {
  maxRetriesPerRequest: 2,
  enableReadyCheck: true,
});

export async function cacheLookup(key: string, value: unknown, ttlSeconds = 3600) {
  await redis.set(`lookup:${key}`, JSON.stringify(value), "EX", ttlSeconds);
}

export async function getCachedLookup<T>(key: string): Promise<T | null> {
  const raw = await redis.get(`lookup:${key}`);
  return raw ? JSON.parse(raw) as T : null;
}
```

**Install**
```bash
npm install ioredis
```

**Gotchas**
- Redis docs note `node-redis` is recommended for new projects, but ioredis is supported and works.
- Use `rediss://` when Redis Cloud requires TLS.
- Free-tier snippets found: 30 MB/no credit card on Redis Cloud (confirm during signup). Hackathon Devpost prize mentions 10k Redis Cloud credits.

---

## Submission / Shipables requirements

**Devpost page:** https://ship-to-prod.devpost.com/

**Must submit**
- 3-minute demo recording + all Devpost details.
- Public GitHub repo.
- Publish your skill to https://shipables.dev.
- Use at least 3 sponsor tools.
- Team size max 4.
- Hacking window Apr 24 11:00 AM PT → 4:30 PM PT; late submissions cut off.
- No previous projects; GitHub repo must be submitted.

**Judging (20% each)**
- Autonomy
- Idea
- Technical Implementation
- Tool Use (3+ sponsor tools)
- Presentation / 3-minute demo

**Shipables / Agent Skills format**
- Shipables: https://shipables.dev; docs link to Agent Skills standard: https://agentskills.io
- Skill directory must contain `SKILL.md`.
- `SKILL.md` requires YAML frontmatter with:
  - `name` required, lowercase letters/numbers/hyphens, max 64 chars, must match parent dir.
  - `description` required, max 1024 chars.
  - optional `license`, `compatibility`, `metadata`, `allowed-tools`.
- Optional dirs: `scripts/`, `references/`, `assets/`.
- Validate with `skills-ref validate ./my-skill` if available.

**Recommended project sponsor-tool story**
- TinyFish extracts quotes from live web pages.
- Redis caches/dedupes lookup results and stores job state.
- x402 monetizes `/api/lookup` at `$0.02` per lookup.
- Senso/cited.md publishes final findings as citable agent-native context.

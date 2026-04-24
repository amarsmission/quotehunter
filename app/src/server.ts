import "dotenv/config";
import express from "express";
import { QuoteRequestSchema } from "./types.js";
import { runQuoteAgent } from "./agent.js";
import { cacheGet, cacheSet, cacheStats } from "./integrations/redis.js";

const app = express();
app.use(express.json());

const PORT = Number(process.env.PORT || 3200);
const PUBLIC_URL = process.env.PUBLIC_URL || `http://localhost:${PORT}`;

// -------- Landing --------
app.get("/", (_req, res) => {
  res.setHeader("Content-Type", "text/html");
  res.end(`<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>QuoteHunter — autonomous supplier quotes</title>
  <style>
    :root { --bg:#0E0F0F; --accent:#31F794; --text:#E4E9E6; --panel:#151716; --border:#2E3131; --muted:#8A908C; --warn:#FFD166; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", ui-sans-serif, system-ui, sans-serif; max-width: 1040px; margin: 34px auto 54px; padding: 0 20px; background: radial-gradient(circle at top right, rgba(49,247,148,.12), transparent 34%), var(--bg); color: var(--text); line-height: 1.5; }
    h1 { color: var(--accent); font-size: clamp(2.3rem, 6vw, 4.8rem); margin: 0 0 10px; letter-spacing: -0.06em; line-height: .95; }
    h2 { margin: 0 0 14px; font-size: 1rem; color: var(--muted); text-transform: uppercase; letter-spacing: .12em; }
    a { color: inherit; }
    .accent { color: var(--accent); }
    .shell { display: grid; gap: 18px; }
    .hero { display:grid; grid-template-columns: minmax(0, 1.2fr) minmax(320px, .8fr); gap: 22px; align-items:end; }
    .lede { font-size: 1.14rem; color: #c4cbc7; max-width: 720px; margin: 0 0 18px; }
    .tag { display:inline-flex; align-items:center; gap:6px; background:#1f2220; color:#BAC2BE; padding:5px 9px; border-radius:999px; font-size:12px; margin:0 6px 6px 0; border:1px solid var(--border); }
    .panel { background: rgba(21,23,22,.86); border: 1px solid var(--border); border-radius: 18px; padding: 18px; box-shadow: 0 18px 60px rgba(0,0,0,.28); }
    label { display:block; font-size: 12px; color: var(--muted); margin: 0 0 6px; text-transform: uppercase; letter-spacing: .09em; }
    input { background: #0f1110; color: var(--text); border: 1px solid var(--border); padding: 13px 14px; font-size: 15px; border-radius: 11px; width: 100%; margin-bottom: 12px; font-family: inherit; outline: none; }
    input:focus { border-color: rgba(49,247,148,.75); box-shadow: 0 0 0 3px rgba(49,247,148,.1); }
    input:disabled, button:disabled { opacity: .58; cursor: wait; }
    button, .btn { display:inline-flex; align-items:center; justify-content:center; gap:8px; background: var(--accent); color: var(--bg); border: 0; padding: 13px 18px; font-weight: 800; border-radius: 11px; cursor: pointer; font-size: 15px; text-decoration:none; font-family: inherit; }
    button:hover, .btn:hover { filter: brightness(1.08); transform: translateY(-1px); }
    .btn.secondary, button.secondary { background: transparent; color: var(--text); border:1px solid var(--border); }
    .muted { color: var(--muted); font-size: 13px; }
    .row { display:flex; gap:10px; }
    .row > * { flex:1; }
    .status { display:none; align-items:center; gap: 10px; width: fit-content; max-width:100%; padding:9px 12px; border-radius:999px; background:#1f2220; color:var(--accent); font-size:13px; margin: 18px 0 0; border:1px solid rgba(49,247,148,.35); flex-wrap:wrap; }
    .status.on { display:flex; }
    .status.cached { color:#9FE7FF; border-color: rgba(159,231,255,.35); }
    .status.fresh { color:var(--accent); border-color: rgba(49,247,148,.5); }
    .status.error { color:#FF8A8A; border-color: rgba(255,138,138,.4); }
    .status.loading { animation: pulse 1.4s ease-in-out infinite; }
    .dotty::after { content:""; animation:dots 1.2s steps(4,end) infinite; }
    @keyframes dots { 0%{content:""}25%{content:"."}50%{content:".."}75%,100%{content:"..."} }
    @keyframes pulse { 0%,100%{box-shadow:0 0 0 0 rgba(49,247,148,.2)} 50%{box-shadow:0 0 0 8px rgba(49,247,148,.04)} }
    #progress { display:none; margin-top:12px; color:#BAC2BE; font-size:14px; }
    #progress.on { display:block; }
    .progress-line { padding: 8px 0; border-bottom: 1px solid rgba(46,49,49,.65); }
    .progress-line:last-child { border-bottom:0; }
    #results { display:grid; gap:16px; margin-top: 22px; }
    .best { border-color: rgba(49,247,148,.55); background: linear-gradient(145deg, rgba(49,247,148,.12), rgba(21,23,22,.94) 42%); }
    .best-top { display:flex; justify-content:space-between; gap:16px; align-items:flex-start; }
    .supplier { font-size: clamp(1.8rem, 4vw, 3.1rem); line-height:1; letter-spacing:-.04em; margin: 0 0 8px; }
    .price { font-size: clamp(2rem, 5vw, 4rem); color: var(--accent); font-weight: 900; letter-spacing:-.05em; line-height:1; white-space:nowrap; }
    .unit { color:#BAC2BE; font-size: .95rem; margin-top:4px; }
    .facts { display:flex; gap:10px; flex-wrap:wrap; margin:18px 0; }
    .fact { background:#101211; border:1px solid var(--border); border-radius:12px; padding:10px 12px; min-width: 130px; }
    .fact b { display:block; font-size:12px; color:var(--muted); text-transform:uppercase; letter-spacing:.08em; margin-bottom:2px; }
    .summary { border-left: 4px solid var(--accent); }
    table { width:100%; border-collapse: collapse; overflow:hidden; border-radius:14px; }
    th, td { text-align:left; padding:13px 12px; border-bottom:1px solid var(--border); vertical-align:top; }
    th { color:var(--muted); font-size:12px; text-transform:uppercase; letter-spacing:.08em; font-weight:700; }
    tr:last-child td { border-bottom:0; }
    td.price-cell { color:var(--accent); font-weight:800; white-space:nowrap; }
    .source { display:inline-block; max-width: 270px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#9FE7FF; }
    .badge { display:inline-flex; align-items:center; gap:5px; padding:4px 8px; border-radius:999px; background:rgba(49,247,148,.12); border:1px solid rgba(49,247,148,.35); color:var(--accent); font-size:12px; text-decoration:none; }
    .footer { display:flex; justify-content:space-between; gap:14px; flex-wrap:wrap; align-items:center; color:var(--muted); font-size:12px; }
    #raw { display:none; margin-top: 12px; white-space: pre-wrap; background: #080908; padding: 16px; border-radius: 12px; border: 1px solid var(--border); max-height: 54vh; overflow:auto; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color:#C9D1CD; }
    #raw.on { display:block; }
    @media (max-width: 820px) { .hero { grid-template-columns: 1fr; } .best-top, .footer { display:block; } .price { margin-top: 14px; } .row { flex-direction:column; gap:0; } table { display:block; overflow-x:auto; } }
  </style>
</head>
<body>
  <main class="shell">
    <section class="hero">
      <div>
        <h1>QuoteHunter <span class="accent">◢</span></h1>
        <p class="lede">Autonomous agent hunts <span class="accent">real supplier quotes</span> on the open web, cites every price to source, and compounds your company knowledge base.</p>
        <p class="muted"><span class="tag">TinyFish scraping</span><span class="tag">Senso cited.md</span><span class="tag">Redis cache</span><span class="tag">OpenAI agent</span></p>
      </div>
      <form id="quoteForm" class="panel" onsubmit="go(event)">
        <label for="material">Material spec</label>
        <input id="material" placeholder="e.g. aluminum cans 355mL" value="aluminum cans 355mL">
        <div class="row">
          <div><label for="region">Region</label><input id="region" placeholder="Region" value="North America"></div>
          <div><label for="volume">Volume</label><input id="volume" placeholder="Volume" value="40 truckloads"></div>
        </div>
        <button id="huntBtn" type="submit">Hunt quotes →</button>
        <div id="status" class="status"></div>
        <div id="progress"></div>
      </form>
    </section>

    <section id="results"></section>
  </main>

  <script>
    const money = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 });
    const progressMessages = [
      'Brainstorming supplier URLs...',
      'Scraping 3 supplier portals via TinyFish...',
      'Normalizing quotes...',
      'Publishing to Senso KB...'
    ];
    let progressTimer;

    function esc(value) {
      return String(value ?? '').replace(/[&<>"']/g, function(c) {
        return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
      });
    }
    function attr(value) { return esc(value); }
    function priceText(q) {
      if (!q || Number(q.price) === 0) return 'Quote on request';
      return esc((q.currency || 'USD') + ' ' + money.format(q.price) + (q.priceUnit ? ' / ' + q.priceUnit : ''));
    }
    function lead(q) { return q && q.leadTimeDays ? esc(q.leadTimeDays + ' days') : 'Not listed'; }
    function moq(q) { return q && q.moq ? esc(q.moq) : 'Not listed'; }
    function sourceLink(url) {
      if (!url) return '<span class="muted">No source</span>';
      return '<a class="source" href="' + attr(url) + '" target="_blank" rel="noreferrer" title="' + attr(url) + '">' + esc(url.replace(/^https?:\\/\\//, '')) + '</a>';
    }
    function setDisabled(disabled) {
      document.querySelectorAll('#quoteForm input, #huntBtn').forEach(function(el) { el.disabled = disabled; });
    }
    function startProgress() {
      const status = document.getElementById('status');
      const progress = document.getElementById('progress');
      status.className = 'status on loading';
      status.innerHTML = '<span class="dotty">⏳ Agent hunting live quotes</span>';
      progress.className = 'on';
      progress.innerHTML = '<div class="progress-line">' + progressMessages[0] + '</div>';
      let i = 1;
      clearInterval(progressTimer);
      progressTimer = setInterval(function() {
        if (i < progressMessages.length) {
          progress.innerHTML += '<div class="progress-line">' + progressMessages[i++] + '</div>';
        }
      }, 1800);
    }
    function stopProgress() {
      clearInterval(progressTimer);
      document.getElementById('progress').className = '';
    }
    function renderStatus(sheet, elapsedMs) {
      const status = document.getElementById('status');
      const cached = !!sheet.cached;
      const timing = cached ? elapsedMs + 'ms' : Math.max(1, Math.round(elapsedMs / 1000)) + 's';
      const copy = cached
        ? '✓ Quote sheet ready · cached (' + timing + ')'
        : '✓ Hunted ' + (sheet.quotes ? sheet.quotes.length : 0) + ' sources in ' + timing + ' · fresh';
      const idHint = sheet.citedMdId ? ' (id ' + esc(String(sheet.citedMdId).slice(0,8)) + ')' : '';
      const kb = sheet.citedMdUrl ? ' <a class="badge" href="' + attr(sheet.citedMdUrl) + '" target="_blank" rel="noreferrer" title="Synced to Senso KB' + (sheet.citedMdId ? ' — id ' + esc(String(sheet.citedMdId)) : '') + '. Click to learn more about cited.md↗">Synced to Senso KB' + idHint + ' ↗</a>' : '';
      status.className = 'status on ' + (cached ? 'cached' : 'fresh');
      status.innerHTML = '<span>' + esc(copy) + '</span>' + kb;
    }
    function renderResults(sheet, elapsedMs) {
      renderStatus(sheet, elapsedMs);
      const best = sheet.bestQuote;
      const rows = (sheet.quotes || []).map(function(q) {
        return '<tr><td><strong>' + esc(q.supplier) + '</strong></td><td class="price-cell">' + priceText(q) + '</td><td>' + moq(q) + '</td><td>' + lead(q) + '</td><td>' + sourceLink(q.sourceUrl) + '</td></tr>';
      }).join('');
      const bestHtml = best ? '<article class="panel best"><h2>Best quote found</h2><div class="best-top"><div><p class="supplier">' + esc(best.supplier) + '</p><p class="muted">This is the current win based on discovered supplier pricing.</p></div><div><div class="price">' + priceText(best) + '</div><div class="unit">' + esc(best.priceUnit || 'unit price') + '</div></div></div><div class="facts"><div class="fact"><b>MOQ</b>' + moq(best) + '</div><div class="fact"><b>Lead time</b>' + lead(best) + '</div><div class="fact"><b>Scraped</b>' + esc(best.scrapedAt ? new Date(best.scrapedAt).toLocaleString() : 'Just now') + '</div></div>' + (best.notes ? '<p>' + esc(best.notes) + '</p>' : '') + '<a class="btn" href="' + attr(best.sourceUrl) + '" target="_blank" rel="noreferrer">Open supplier source ↗</a></article>' : '';
      document.getElementById('results').innerHTML = bestHtml + '<article class="panel"><h2>All suppliers</h2><table><thead><tr><th>Supplier</th><th>Price</th><th>MOQ</th><th>Lead time</th><th>Source link</th></tr></thead><tbody>' + (rows || '<tr><td colspan="5" class="muted">No supplier quotes returned.</td></tr>') + '</tbody></table></article><article class="panel summary"><h2>Summary</h2><p>' + esc(sheet.summary || 'No summary returned.') + '</p></article><article class="panel"><div class="footer"><span>Generated ' + esc(sheet.generatedAt ? new Date(sheet.generatedAt).toLocaleString() : 'now') + ' · ' + (sheet.cached ? 'served from Redis cache' : 'fresh hunt') + '</span><span>Powered by TinyFish · Senso · Redis · OpenAI</span></div><button class="secondary" style="margin-top:14px" onclick="toggleRaw()" type="button">Show raw JSON</button><pre id="raw">' + esc(JSON.stringify(sheet, null, 2)) + '</pre></article>';
    }
    function toggleRaw() {
      const raw = document.getElementById('raw');
      const btn = event.currentTarget;
      raw.classList.toggle('on');
      btn.textContent = raw.classList.contains('on') ? 'Hide raw JSON' : 'Show raw JSON';
    }
    async function go(ev) {
      if (ev) ev.preventDefault();
      const started = performance.now();
      document.getElementById('results').innerHTML = '';
      setDisabled(true);
      startProgress();
      const body = {
        material: document.getElementById('material').value,
        region: document.getElementById('region').value,
        volume: document.getElementById('volume').value,
      };
      try {
        const r = await fetch('/api/quote', { method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify(body) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Quote hunt failed');
        stopProgress();
        renderResults(j, Math.round(performance.now() - started));
      } catch (e) {
        stopProgress();
        const status = document.getElementById('status');
        status.className = 'status on error';
        status.textContent = '✗ Error: ' + (e.message || e);
      } finally {
        setDisabled(false);
      }
    }
  </script>
</body>
</html>`);
});

// -------- Health --------
app.get("/health", async (_req, res) => {
  const cache = await cacheStats();
  res.json({
    ok: true,
    app: "quote-hunter",
    t: new Date().toISOString(),
    cache,
    env: {
      tinyfish: !!process.env.TINYFISH_API_KEY,
      senso: !!process.env.SENSO_API_KEY,
      redis: !!process.env.REDIS_URL,
      openai: !!process.env.OPENAI_API_KEY,
    },
  });
});

// -------- API --------
app.post("/api/quote", async (req, res) => {
  const parsed = QuoteRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.flatten() });
  }
  const request = parsed.data;

  const cacheKey = `${request.material}:${request.region || ""}:${request.volume || ""}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return res.json({ ...cached, cached: true });

  try {
    const sheet = await runQuoteAgent(request);
    await cacheSet(cacheKey, sheet, 6 * 60 * 60);
    res.json({ ...sheet, cached: false });
  } catch (e: any) {
    console.error("[agent] failed:", e);
    res.status(500).json({ error: e.message ?? "Agent failed" });
  }
});

// Only listen when run directly (local dev). Vercel imports `app` as serverless handler.
if (import.meta.url === `file://${process.argv[1]}`) {
  app.listen(PORT, () => {
    console.log(`🎯 QuoteHunter listening on ${PUBLIC_URL}`);
  });
}

export default app;

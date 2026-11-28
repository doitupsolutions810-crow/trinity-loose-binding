/**
 * Trinity Loose Binding - five tools, zero automatic gates.
 * Evolution: parallel invoke-batch + aggregate dashboard.
 */
import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";

const PORT = Number(process.env.PORT) || 4210;
const DATA = path.join(process.cwd(), "data");
fs.mkdirSync(DATA, { recursive: true });

const URLS: Record<string, string> = {
  institution: process.env.INSTITUTION_URL || "http://localhost:4201",
  federation: process.env.FEDERATION_URL || "http://localhost:4202",
  portfolio: process.env.PORTFOLIO_URL || "http://localhost:4203",
  attest: process.env.ATTEST_URL || "http://localhost:4204",
  treasury: process.env.TREASURY_URL || "http://localhost:4205",
};

const TOOLS = [
  { id: "institution", name: "Persistent Institution", port: 4201, actions: ["tick", "queue", "daemon/start", "daemon/stop", "veto", "status", "curriculum", "batch-tick"] },
  { id: "federation", name: "Federated Network", port: 4202, actions: ["status", "sync", "broadcast", "resolve", "adoption", "peers", "reputation"] },
  { id: "portfolio", name: "Calibrated Portfolio", port: 4203, actions: ["rank", "brier", "reliability", "audit", "record", "brier-decay", "holdout"] },
  { id: "attest", name: "Attested Agent", port: 4204, actions: ["drafts", "attested", "quorum/open", "next-refines", "ledger", "graph"] },
  { id: "treasury", name: "Self-Funding", port: 4205, actions: ["treasury", "break-even", "marketplace", "metering/summary", "envelopes", "spend-check"] },
];

interface Invocation { ts: number; tool: string; action: string; ok: boolean; status?: number; error?: string; ms: number; }

function logInvocation(entry: Invocation) {
  fs.appendFileSync(path.join(DATA, "history.jsonl"), JSON.stringify(entry) + "\n");
}
function loadHistory(limit = 50): Invocation[] {
  try {
    const raw = fs.readFileSync(path.join(DATA, "history.jsonl"), "utf8");
    return raw.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as Invocation).slice(-limit);
  } catch { return []; }
}
async function probe(url: string): Promise<{ ok: boolean; body?: unknown; error?: string }> {
  try {
    const r = await fetch(url + "/health", { signal: AbortSignal.timeout(2500) });
    if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
    return { ok: true, body: await r.json() };
  } catch (e: any) {
    return { ok: false, error: e?.message || "unreachable" };
  }
}
function actionPath(tool: string, action: string): { method: string; path: string } {
  const map: Record<string, Record<string, { method: string; path: string }>> = {
    institution: {
      tick: { method: "POST", path: "/api/institution/tick" },
      queue: { method: "GET", path: "/api/institution/queue" },
      "daemon/start": { method: "POST", path: "/api/institution/daemon/start" },
      "daemon/stop": { method: "POST", path: "/api/institution/daemon/stop" },
      veto: { method: "POST", path: "/api/institution/veto" },
      status: { method: "GET", path: "/api/institution/status" },
      curriculum: { method: "GET", path: "/api/institution/curriculum" },
      "batch-tick": { method: "POST", path: "/api/institution/batch-tick" },
    },
    federation: {
      status: { method: "GET", path: "/api/federation/status" },
      sync: { method: "POST", path: "/api/federation/sync" },
      broadcast: { method: "POST", path: "/api/federation/broadcast" },
      resolve: { method: "POST", path: "/api/federation/resolve" },
      adoption: { method: "GET", path: "/api/federation/adoption" },
      peers: { method: "GET", path: "/api/federation/peers" },
      reputation: { method: "GET", path: "/api/federation/reputation" },
    },
    portfolio: {
      rank: { method: "GET", path: "/api/portfolio/rank" },
      brier: { method: "GET", path: "/api/portfolio/brier" },
      reliability: { method: "GET", path: "/api/portfolio/reliability" },
      audit: { method: "POST", path: "/api/portfolio/audit" },
      record: { method: "POST", path: "/api/portfolio/record" },
      "brier-decay": { method: "GET", path: "/api/portfolio/brier-decay" },
      holdout: { method: "POST", path: "/api/portfolio/holdout" },
    },
    attest: {
      drafts: { method: "GET", path: "/api/drafts" },
      attested: { method: "GET", path: "/api/attested" },
      "quorum/open": { method: "POST", path: "/api/quorum/open" },
      "next-refines": { method: "POST", path: "/api/next-refines" },
      ledger: { method: "GET", path: "/api/ledger" },
      graph: { method: "GET", path: "/api/attested/graph" },
    },
    treasury: {
      treasury: { method: "GET", path: "/api/treasury" },
      "break-even": { method: "GET", path: "/api/treasury/break-even" },
      marketplace: { method: "GET", path: "/api/marketplace" },
      "metering/summary": { method: "GET", path: "/api/metering/summary" },
      envelopes: { method: "GET", path: "/api/treasury/envelopes" },
      "spend-check": { method: "POST", path: "/api/treasury/spend-check" },
    },
  };
  return map[tool]?.[action] || { method: "GET", path: "/health" };
}

const app = express();
app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true, system: "loose-binding", binding: "none", tools: TOOLS.map((t) => t.id) }));
app.get("/api/tools", (_req, res) => res.json({ binding: "loose", description: "Five independent tools. No automatic gates.", tools: TOOLS, urls: URLS }));
app.get("/api/status", async (_req, res) => {
  const results: Record<string, unknown> = {};
  await Promise.all(Object.entries(URLS).map(async ([id, url]) => { results[id] = { url, ...(await probe(url)) }; }));
  res.json({ binding: "loose", note: "Status is observational only.", tools: results });
});

app.post("/api/invoke/:tool/:action", async (req, res) => {
  const { tool, action } = req.params;
  if (!URLS[tool]) return res.status(404).json({ error: `unknown tool: ${tool}` });
  const { method, path: p } = actionPath(tool, action);
  const t0 = Date.now();
  try {
    const r = await fetch(URLS[tool] + p, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "GET" || method === "HEAD" ? undefined : JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(15000),
    });
    const text = await r.text();
    let body: unknown = text;
    try { body = JSON.parse(text); } catch { /* keep */ }
    logInvocation({ ts: Date.now(), tool, action, ok: r.ok, status: r.status, ms: Date.now() - t0 });
    res.status(r.status).json({ binding: "loose", tool, action, upstream: { status: r.status, body } });
  } catch (e: any) {
    logInvocation({ ts: Date.now(), tool, action, ok: false, error: e?.message || "fetch failed", ms: Date.now() - t0 });
    res.status(502).json({ binding: "loose", tool, action, error: e?.message || "upstream unreachable", note: "Other tools remain available." });
  }
});

app.get("/api/history", (req, res) => {
  res.json(loadHistory(Math.min(200, Number(req.query.limit) || 50)));
});

app.post("/api/invoke-batch", async (req, res) => {
  const calls = Array.isArray(req.body?.calls) ? req.body.calls : [];
  if (!calls.length) return res.status(400).json({ error: "calls: [{tool, action, body?}] required" });
  const results = await Promise.all(calls.slice(0, 12).map(async (c: any) => {
    const tool = c.tool, action = c.action;
    if (!URLS[tool]) return { tool, action, ok: false, error: "unknown tool" };
    const { method, path: p } = actionPath(tool, action);
    const t0 = Date.now();
    try {
      const r = await fetch(URLS[tool] + p, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "GET" || method === "HEAD" ? undefined : JSON.stringify(c.body || {}),
        signal: AbortSignal.timeout(12000),
      });
      const text = await r.text();
      let body: unknown = text;
      try { body = JSON.parse(text); } catch { /* keep */ }
      logInvocation({ ts: Date.now(), tool, action, ok: r.ok, status: r.status, ms: Date.now() - t0 });
      return { tool, action, ok: r.ok, status: r.status, body, ms: Date.now() - t0 };
    } catch (e: any) {
      logInvocation({ ts: Date.now(), tool, action, ok: false, error: e?.message, ms: Date.now() - t0 });
      return { tool, action, ok: false, error: e?.message || "fail", ms: Date.now() - t0 };
    }
  }));
  res.json({ binding: "loose", count: results.length, results });
});

app.get("/api/dashboard", async (_req, res) => {
  const health: Record<string, unknown> = {};
  await Promise.all(Object.entries(URLS).map(async ([id, url]) => { health[id] = { url, ...(await probe(url)) }; }));
  const hist = loadHistory(100);
  const byTool: Record<string, { ok: number; fail: number; avgMs: number }> = {};
  for (const h of hist) {
    if (!byTool[h.tool]) byTool[h.tool] = { ok: 0, fail: 0, avgMs: 0 };
    if (h.ok) byTool[h.tool].ok++; else byTool[h.tool].fail++;
    byTool[h.tool].avgMs += h.ms || 0;
  }
  for (const k of Object.keys(byTool)) {
    const n = byTool[k].ok + byTool[k].fail;
    byTool[k].avgMs = n ? Math.round(byTool[k].avgMs / n) : 0;
  }
  res.json({ binding: "loose", health, invocationStats: byTool, recent: hist.slice(-10) });
});

app.listen(PORT, () => {
  console.log(`Trinity Loose Binding on :${PORT}`);
  console.log("  No gates. Five tools. Operator decides.");
});

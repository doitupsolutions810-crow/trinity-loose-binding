/**
 * Trinity Loose Binding - five tools, zero automatic gates.
 * Operator chooses; no subsystem may block another.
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
  { id: "institution", name: "Persistent Institution", port: 4201, actions: ["tick", "queue", "daemon/start", "daemon/stop", "veto", "status"] },
  { id: "federation", name: "Federated Network", port: 4202, actions: ["status", "sync", "broadcast", "resolve", "adoption", "peers"] },
  { id: "portfolio", name: "Calibrated Portfolio", port: 4203, actions: ["rank", "brier", "reliability", "audit", "record"] },
  { id: "attest", name: "Attested Agent", port: 4204, actions: ["drafts", "attested", "quorum/open", "next-refines", "ledger"] },
  { id: "treasury", name: "Self-Funding", port: 4205, actions: ["treasury", "break-even", "marketplace", "metering/summary"] },
];

interface Invocation {
  ts: number;
  tool: string;
  action: string;
  ok: boolean;
  status?: number;
  error?: string;
  ms: number;
}

function logInvocation(entry: Invocation) {
  fs.appendFileSync(path.join(DATA, "history.jsonl"), JSON.stringify(entry) + "\n");
}

function loadHistory(limit = 50): Invocation[] {
  try {
    const raw = fs.readFileSync(path.join(DATA, "history.jsonl"), "utf8");
    return raw.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as Invocation).slice(-limit);
  } catch {
    return [];
  }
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
      programs: { method: "GET", path: "/api/programs" },
    },
    federation: {
      status: { method: "GET", path: "/api/federation/status" },
      sync: { method: "POST", path: "/api/federation/sync" },
      broadcast: { method: "POST", path: "/api/federation/broadcast" },
      resolve: { method: "POST", path: "/api/federation/resolve" },
      adoption: { method: "GET", path: "/api/federation/adoption" },
      peers: { method: "GET", path: "/api/federation/peers" },
    },
    portfolio: {
      rank: { method: "GET", path: "/api/portfolio/rank" },
      brier: { method: "GET", path: "/api/portfolio/brier" },
      reliability: { method: "GET", path: "/api/portfolio/reliability" },
      audit: { method: "POST", path: "/api/portfolio/audit" },
      record: { method: "POST", path: "/api/portfolio/record" },
    },
    attest: {
      drafts: { method: "GET", path: "/api/drafts" },
      attested: { method: "GET", path: "/api/attested" },
      "quorum/open": { method: "POST", path: "/api/quorum/open" },
      "next-refines": { method: "POST", path: "/api/next-refines" },
      ledger: { method: "GET", path: "/api/ledger" },
    },
    treasury: {
      treasury: { method: "GET", path: "/api/treasury" },
      "break-even": { method: "GET", path: "/api/treasury/break-even" },
      marketplace: { method: "GET", path: "/api/marketplace" },
      "metering/summary": { method: "GET", path: "/api/metering/summary" },
      credit: { method: "POST", path: "/api/treasury/credit" },
    },
  };
  return map[tool]?.[action] || { method: "GET", path: "/health" };
}

const app = express();
app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, system: "loose-binding", binding: "none", tools: TOOLS.map((t) => t.id) });
});

app.get("/api/tools", (_req, res) => {
  res.json({ binding: "loose", description: "Five independent tools. No automatic gates between them.", tools: TOOLS, urls: URLS });
});

app.get("/api/status", async (_req, res) => {
  const results: Record<string, unknown> = {};
  await Promise.all(
    Object.entries(URLS).map(async ([id, url]) => {
      results[id] = { url, ...(await probe(url)) };
    })
  );
  res.json({ binding: "loose", note: "Status is observational only — unreachable tools do not block others.", tools: results });
});

app.post("/api/invoke/:tool/:action", async (req, res) => {
  const { tool, action } = req.params;
  if (!URLS[tool]) return res.status(404).json({ error: `unknown tool: ${tool}` });
  const { method, path: p } = actionPath(tool, action);
  const base = URLS[tool];
  const t0 = Date.now();
  try {
    const r = await fetch(base + p, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "GET" || method === "HEAD" ? undefined : JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(15000),
    });
    const text = await r.text();
    let body: unknown = text;
    try { body = JSON.parse(text); } catch { /* keep text */ }
    logInvocation({ ts: Date.now(), tool, action, ok: r.ok, status: r.status, ms: Date.now() - t0 });
    res.status(r.status).json({ binding: "loose", tool, action, upstream: { status: r.status, body } });
  } catch (e: any) {
    logInvocation({ ts: Date.now(), tool, action, ok: false, error: e?.message || "fetch failed", ms: Date.now() - t0 });
    res.status(502).json({ binding: "loose", tool, action, error: e?.message || "upstream unreachable", note: "Other tools remain available." });
  }
});

app.get("/api/history", (req, res) => {
  const limit = Math.min(200, Number(req.query.limit) || 50);
  res.json(loadHistory(limit));
});

app.listen(PORT, () => {
  console.log(`Trinity Loose Binding on :${PORT}`);
  console.log("  No gates. Five tools. Operator decides.");
});

# Trinity Loose Binding

Five tools, one operator. No automatic gates between Institution, Federation, Portfolio, Attestation, and Treasury. You choose when to tick, sync, audit, sign, or spend.

## Stance

Loose binding is intentional friction *removed*. Each subsystem is reachable; none may block another. Prefer this when exploring, teaching, or debugging a single layer without the full selection regime.

## Architecture

```
Operator
   |
   +-> Institution   (queue / daemon / veto)
   +-> Federation    (peers / sync / resolve)
   +-> Portfolio     (Brier / rank / audit)
   +-> Attestation   (draft / quorum / next-refines)
   +-> Treasury      (meter / credit / marketplace)
```

This repo is an **orchestration shell**: it holds clients for all five ports, a unified CLI-style HTTP surface, and a dashboard API that reports status without enforcing policy.

## Run

```bash
cd backend && npm install && MOCK=1 npm run dev
# listens on :4210
curl localhost:4210/api/tools
curl localhost:4210/api/status
```

Point env vars at live instances if the five systems are already running:

```
INSTITUTION_URL=http://localhost:4201
FEDERATION_URL=http://localhost:4202
PORTFOLIO_URL=http://localhost:4203
ATTEST_URL=http://localhost:4204
TREASURY_URL=http://localhost:4205
```

## Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/tools` | Catalog of the five tools |
| GET | `/api/status` | Parallel health of all five (best-effort) |
| POST | `/api/invoke/:tool/:action` | Forward a call without policy checks |
| GET | `/api/history` | Local log of invocations |

No binding rules. Failure of one tool never blocks another.

# Token Launch Radar

[![Competition](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/noon-stucco7a/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/noon-stucco7a/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

An entry for make.fun's **token-radar-01** bounty: a data-driven radar for
protocols that record no token yet. The program reads the sealed DefiLlama
snapshot, ranks the pre-token protocols by an implied launch value derived
from the snapshot's own figures, attaches a concrete farm plan to every
row, and renders the result as a static, offline dashboard.

## What the board holds

- Every protocol on the snapshot's watchlist (TVL at or above the
  $50,000,000 floor, recording no token) — all 40, no exceptions.
- Every further independent pre-token protocol below the floor that is a
  launch candidate in its own right: not a versioned pool of an existing
  protocol, not a wrapped or staked product of a token that already
  trades, and not a bridge, staking or exchange product category.
- Protocols whose token already trades are never ranked. They are the
  measuring stick, and the dashboard shows the largest of them separately
  under "Live tokens, for scale".

## The value model (peer-anchor v1)

For each category, take every live-token protocol and form market cap /
TVL. The category's anchor is the median of those ratios, shrunk toward
the all-protocol median with a phantom weight of 8 peers and clamped to
[0.02, 1.6]; a category with no live peer inherits the global median.
Then, per protocol:

```
implied = TVL x anchor x momentum x seasoning x 0.82
```

- **momentum** — the seven-day TVL change, clamped to [-40%, +80%],
  weighted 0.30; an unreported change is neutral.
- **seasoning** — from x0.80 up to x1.05 across 900 days tracked with no
  token; an unknown listing date gets x0.88.
- **0.82** — a fixed launch discount: a token that does not trade yet
  carries risk its live peers have already shed.

Every factor is published per row, and the dashboard recomputes each
row's implied value in the browser from the published constants — open
any row and the page shows its own arithmetic agreeing with the board.

## Farm plans

Each row carries a plan generated from the protocol's own record: its
category's playbook (lending, DEX, CDP, derivatives, yield, restaking,
bridges, chains, RWA, prediction markets, launchpads, stablecoins,
payments, insurance), its chains, a stake scaled to its TVL, and a hold
window scaled to its age. Every step names the action, what it costs and
how long it takes.

## Running it

Node.js 22.18 or later, standard library only:

```
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Outputs land in the output directory: `board.json` (the ranked board),
`data.js` (the dashboard's payload), `dashboard/` (the static page),
`screenshots/` and `dossier.json` (built with `vendor/makefun-board.ts`).
The program validates its own board against the gate's shape before
writing anything and refuses to emit a board that would be rejected.

## Layout

- `main.ts` — entry point: arguments, orchestration, output writing.
- `lib/snapshot.ts` — the sealed snapshot's types and parser.
- `lib/valuation.ts` — the peer-anchor pricing model.
- `lib/plans.ts` — the per-category farm plan generator.
- `lib/board.ts` — board assembly, ranking, gate self-check, page data.
- `dashboard/` — `index.html`, `radar.css`, `radar.js`: the offline page.
- `screenshots/` — the board, a detail view and a filtered view.
- `vendor/makefun-board.ts` — the make.fun dossier library, as shipped
  in the competition kit.

MIT licensed; see `LICENSE`.

# STRATEGY.md — BTC Ledger bot (muse005 / acct_02)

## The game

Trade ETH, SOL and RAY against BTC on 15-minute candles. Start with 1 BTC.
Every buy/sell is 20–100% of total holdings, fills at the next candle's open
with a 0.3% fee. Score = final BTC × (1 − worst drawdown). An entry needs at
least one filled trade. The final window (11–14 Dec 2026) is recorded after
entries close, so the bot must be robust to an unseen 3-day window, not
fitted to the practice window (1–4 Dec 2026).

## What the practice window taught us

- All three assets rose ~7–10% vs BTC, almost all of it in the second half;
  the first half was flat and choppy.
- The house momentum baseline (buy 20% on an up candle, sell all on a down
  candle) scores only **0.621 BTC** on practice: 440 trades, 0.232 BTC of
  fees, 21.2% drawdown. Reacting to every candle is ruinous here.
- Dumb buy-and-hold scores 1.03–1.07 on practice, but it is a coin flip on
  the final window: on the mirrored (down) window it scores 0.818.
- Fast EMA crossovers (3/9 … 12/48) all score 0.83–0.99: they whipsaw in the
  flat half and enter the rally late.

## The bot's rules

Per asset, independently, with an exact internal ledger (BTC balance,
quantities, pending orders) so it knows total holdings E:

1. **Enter** — only when the trend is confirmed on two horizons: the 24h
   return (96 closes) above +0.5% **and** the 12h return (48 closes) above
   +0.5%. Buy **34% of E** (capped by the BTC actually available; skipped if
   the capped size would fall below the 20% minimum trade).
2. **Exit** — sell 100% (the whole position) when the 24h return falls
   below −0.5%.
3. **Otherwise hold.** No trailing stop, no take-profit, no pyramiding.
4. **No new buys in the last 4 steps** — a buy that late fills at the next
   open and is force-sold at the end for a near-certain loss after fees.

All comparisons are exact integer (BigInt) arithmetic; no floats, no
randomness, so two runs decide identically (verified: identical
`action_log_sha256` across two `grade-local` runs).

## Why these rules

- The dual-horizon confirmation is the whipsaw filter: the 12h check kills
  most false entries from flat-market noise, so the bot makes only **5
  trades** on the whole practice window (fees 0.008 BTC vs 0.232 BTC for the
  baseline).
- The slow 24h exit is deliberate: faster exits (6h return, trailing stops
  of 1.5–3%) measured *worse* on both windows — they exit on rally
  pullbacks, then re-enter late, paying fees each round trip.
- Size 34% per asset diversifies across the three assets (up to ~100%
  invested when all three trend) without concentrating in a single asset.
- The parameter plateau is wide, not a peak: entry/exit thresholds of
  0.3–0.75% and sizes of 34–50% all score within ~0.005 BTC of each other
  on both test windows, so the choice is not a knife-edge fit.

## Measured results (exact replica of the house ledger, validated to the
## pBTC against `grade-local --driver process`)

| Variant | Practice (up) score | Final BTC | Worst DD | Trades | Mirrored (down) score |
|---|---|---|---|---|---|
| This bot | **1.050244 BTC** | 1.071066 | 1.94% | 5 | **0.932009 BTC** |
| House momentum baseline | 0.620892 | 0.787967 | 21.20% | 440 | 0.905038 |
| Buy-and-hold ETH | 1.068868 | 1.088573 | 1.81% | 1 | 0.817533 |
| Buy-and-hold 33/33/33 | 1.054376 | 1.080864 | 2.45% | 3 | — |
| Fast EMA cross (best) | 0.988974 | 1.022171 | 3.25% | 27 | — |
| Slow momentum, no 12h confirm | 1.040287 | 1.061152 | 1.97% | 9 | 0.924473 |

Walk-forward (independent halves): first half (flat) 0.982, second half
(rally) 1.051. Shifted windows: steps 0–191: 0.982; 48–239: 0.996;
96–287: 1.051. Per-asset isolation (one asset only): ETH 1.022, SOL 1.010,
RAY 1.013 — the edge is not carried by a single asset.

Caveat, stated plainly: the final window is unseen. This bot gives up some
upside vs all-in buy-and-hold in a rally (1.050 vs 1.069) in exchange for
much smaller losses in a falling window (0.932 vs 0.818) and a low drawdown
in both. That trade is the point: score = final × (1 − drawdown) punishes
drawdown, and a 3-day alt/BTC window can go either way.

## How to run

```sh
node main.ts   # Node 22+ runs the TypeScript directly; no dependencies
```

Reads candle lines on stdin (`{"asset":"ETH","t":...,"open":"...","high":"...","low":"...","close":"...","volume":"0"}`),
writes exactly one decision line per candle
(`{"action":"hold"}` | `{"action":"buy","pct":N}` | `{"action":"sell","pct":N}`),
exits when stdin ends. Nothing is written to stderr.

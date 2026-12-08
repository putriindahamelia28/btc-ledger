// BTC Ledger bot: slow dual-horizon momentum, per asset (ETH / SOL / RAY vs BTC).
//
// Strategy (see STRATEGY.md for the full reasoning and the measured backtests):
//   * Enter a position only when the asset is in a confirmed uptrend on BOTH
//     horizons: the 24h return (96 x 15-min closes) above +0.5% AND the 12h
//     return (48 closes) above +0.5%. Buy 34% of total holdings per asset.
//   * Exit the whole position when the 24h return falls below -0.5%.
//   * Otherwise hold. No trailing stop, no take-profit, no pyramiding: on the
//     practice window every one of those additions measured worse (more
//     whipsaw trades, more fees, lower score on both the up window and the
//     mirrored down window).
//   * No new buys in the last 4 steps: a buy that late would fill at the next
//     open and be force-sold at the end for a near-certain loss after fees.
//
// The bot keeps its own exact ledger (BTC balance, quantities, pending
// orders) so it knows total holdings E and the BTC actually available, the
// same way the replay computes them: a buy spends floor(E * pct / 100),
// fills at the next candle's open with a 0.3% fee, a sell of 100% closes the
// whole position. All comparisons are exact BigInt arithmetic; there is no
// floating point and no randomness anywhere, so two runs decide identically.
//
// Protocol (agent-fun/btc-ledger/v1): one JSON line in per candle, exactly
// one JSON decision line out, read until stdin ends, then exit.

const STEP_MS = 15 * 60_000;
const PBTC = 10n ** 12n; // pBTC per BTC; also 10^-12 units per whole unit
const START_PBTC = PBTC;
const FEE_NUM = 9970n; // 0.3% fee: keep 9970/10000
const FEE_DEN = 10000n;
const BUY_PCT = 34;
const NO_BUY_LAST_STEPS = 4;
const TOTAL_STEPS = 288;

// A return above +0.5% is c*1000 > ref*1005; below -0.5% is c*1000 < ref*995.
const UP_NUM = 1005n;
const DN_NUM = 995n;
const RET_DEN = 1000n;

const HOLD_LINE = '{"action":"hold"}\n';

interface PendingOrder {
  side: 'buy' | 'sell';
  /** Buy: the spend in pBTC. Sell: the quantity in 10^-12 units. */
  amount: bigint;
  t: number;
}

interface AssetState {
  closes: bigint[]; // closes seen so far, oldest first
  qty: bigint; // units held, in 10^-12 units
  latest: bigint; // latest close, pBTC per unit
  pending: PendingOrder | null;
}

const assets = new Map<string, AssetState>();
let btc = START_PBTC;
let step = 0;
let lastT: number | null = null;

function afterFee(x: bigint): bigint {
  return (x * FEE_NUM) / FEE_DEN;
}

function stateOf(asset: string): AssetState {
  let s = assets.get(asset);
  if (s === undefined) {
    s = { closes: [], qty: 0n, latest: 0n, pending: null };
    assets.set(asset, s);
  }
  return s;
}

/** Total holdings E: BTC balance plus every position at its latest close. */
function equity(): bigint {
  let e = btc;
  for (const s of assets.values()) {
    if (s.qty > 0n) e += (s.qty * s.latest) / PBTC;
  }
  return e;
}

/** BTC still free to spend: balance less the spend of buys waiting to fill. */
function availableBtc(): bigint {
  let waiting = 0n;
  for (const s of assets.values()) {
    if (s.pending !== null && s.pending.side === 'buy') waiting += s.pending.amount;
  }
  return btc - waiting;
}

function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD_LINE;
  }
  if (c === null || typeof c !== 'object') return HOLD_LINE;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD_LINE;
  }
  const tNum = t as number;
  if (lastT === null || tNum !== lastT) {
    if (lastT !== null) step += 1;
    lastT = tNum;
  }
  const s = stateOf(asset as string);
  const openP = BigInt(open);
  const closeP = BigInt(close);

  // The order decided on this asset's previous line filled at this candle's
  // open, but only when this is the very next step; otherwise it was
  // rejected (no candle at the next step) and nothing changed.
  const p = s.pending;
  s.pending = null;
  if (p !== null && tNum === p.t + STEP_MS) {
    if (p.side === 'buy') {
      const q = (afterFee(p.amount) * PBTC) / openP;
      if (q > 0n) {
        btc -= p.amount;
        s.qty += q;
      }
    } else {
      const gross = (p.amount * openP) / PBTC;
      btc += afterFee(gross);
      s.qty -= p.amount;
    }
  }

  s.latest = closeP;
  s.closes.push(closeP);
  const n = s.closes.length;

  // Holding: exit the whole position once the 24h return turns negative.
  if (s.qty > 0n) {
    if (n > 96 && closeP * RET_DEN < s.closes[n - 97] * DN_NUM) {
      s.pending = { side: 'sell', amount: s.qty, t: tNum };
      return '{"action":"sell","pct":100}\n';
    }
    return HOLD_LINE;
  }

  // Not holding: enter only on a confirmed uptrend on both horizons, and
  // never in the last few steps, where a fill could not be held.
  if (step >= TOTAL_STEPS - NO_BUY_LAST_STEPS) return HOLD_LINE;
  if (n <= 96) return HOLD_LINE;
  if (closeP * RET_DEN <= s.closes[n - 97] * UP_NUM) return HOLD_LINE;
  if (closeP * RET_DEN <= s.closes[n - 49] * UP_NUM) return HOLD_LINE;

  const e = equity();
  let pct = BUY_PCT;
  if ((e * BigInt(pct)) / 100n > availableBtc()) {
    pct = Number((availableBtc() * 100n) / e);
    if (pct < 20) return HOLD_LINE;
  }
  const spend = (e * BigInt(pct)) / 100n;
  if (spend <= 0n) return HOLD_LINE;
  s.pending = { side: 'buy', amount: spend, t: tNum };
  return `{"action":"buy","pct":${pct}}\n`;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  const out = decide(line);
  if (!process.stdout.write(out)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}

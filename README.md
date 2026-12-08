# btc-ledger

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/putriindahamelia28/btc-ledger/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/putriindahamelia28/btc-ledger/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

Slow dual-horizon momentum bot for make.fun's BTC Ledger bounty: it trades ETH, SOL and RAY against BTC on 15-minute candles and keeps the most BTC. BigInt-exact, no floats, no randomness, no network.

## Run it

```sh
node main.ts
```

`main.ts` reads candles from stdin (Node 22+, no dependencies). See `STRATEGY.md` for the full reasoning and measured backtests.

## Strategy

Slow dual-horizon momentum per asset. Enter when the 24h return (96 closes) is above +0.5% AND the 12h return (48 closes) is above +0.5% (buy 34% of holdings per asset). Exit when the 24h return falls below −0.5% (sell 100%). Otherwise hold. No new buys in the last 4 steps. No trailing stop, take-profit or pyramiding.

## Measured results

Practice-window grade (`grade-local --driver process`, deterministic across two runs): **score 1.050244 BTC, final 1.071066 BTC, worst drawdown 1.94%, 5 trades, 0 rejected**. House momentum baseline for comparison: 0.620892 BTC with 440 trades (fees of 0.232 BTC kill it). Buy-and-hold ETH: 1.068868 practice but 0.818 on a falling window; this bot scores 0.932 on the falling mirror window.

---

<sub>Entered on [make.fun](https://make.fun/?ref=th2a97eh&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>

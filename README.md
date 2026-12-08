# ORBIT / Token Radar

[![make.fun Token Radar](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![make.fun rank](https://make.fun/badge/token-radar-01/amwpessy/orbit-token-radar-makefun/rank.svg)](https://make.fun/bounty/token-radar-01)
[![make.fun reward](https://make.fun/badge/token-radar-01/amwpessy/orbit-token-radar-makefun/reward.svg)](https://make.fun/bounty/token-radar-01)

An offline token launch radar built for the [make.fun Token Radar bounty](https://make.fun/bounty/token-radar-01). It ranks candidate protocols from the sealed DefiLlama snapshot, explains peer informed valuation scenarios, and gives each candidate a cost and time bounded research plan. No token launch or reward is promised.

## Run

Requires Node.js 22. From this repository's root:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/kit/input/snapshot.json
```

The entry writes `board.json`, `data.js`, an offline `dashboard/`, three screenshots, and `dossier.json` under `out/`. Open `out/dashboard/index.html` in a browser to inspect the board. It uses only local files.

Run the focused model checks with `node --test tests/model.test.ts`. They cover snapshot validation, peer shrinkage, ranking, token exclusion, farm step bounds, and board to dashboard consistency.

## Model

The board uses the sealed snapshot only. It excludes protocols with a recorded live token, includes the complete 40 name watchlist, and adds early candidates below the $50M TVL floor. It estimates a value scenario from tokenized peer market cap to TVL multiples, TVL size, seven day change, and protocol age. A range around each estimate shows uncertainty. Click a row to see the inputs, an independent browser recomputation, and a protocol specific farm plan.

The model is a research aid, not investment advice. A missing token record is not proof that a token will launch. The farm plans require verification in each protocol's official app before any transaction.

## Source and provenance

`main.ts` is the Node entrypoint, `lib/model.ts` contains scoring and plans, `dashboard/` contains the offline interface, and `vendor/makefun-board.ts` is the unmodified official dossier builder from the make.fun kit. The sealed input is supplied at runtime and is not committed here.

License: MIT.

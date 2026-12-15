# Shared practice prices

The Worker collects public [CoinGecko Onchain prices](https://docs.coingecko.com/reference/onchain-simple-price) for Solana every four minutes. It needs an Analyst or higher API key for 100-mint requests. Next.js can run on a separate host. Leave its tracker variables unset for local-only charts.

## Local check

From this directory, use Node 24 and run the following commands.

```sh
npx wrangler@4.173.1 d1 migrations apply rehearsol-prices --local
npx wrangler@4.173.1 deploy --dry-run
```

For a manual test, set `COINGECKO_API_KEY` and a randomly generated `TRACKER_SECRET` in the ignored `tracker/.dev.vars`. Use the same secret and `TRACKER_URL=http://127.0.0.1:8787` in the app's root `.env.local`. Keep the secret server-side. Start Next.js from the repository root and the emulator from this directory.

```sh
npx wrangler@4.173.1 dev --test-scheduled --port 8787
```

Open a practice portfolio with a priced token. Trigger a collection with `curl http://127.0.0.1:8787/__scheduled`. This uses live API credits. The emulator needs manual triggers. Only one snapshot is saved per four-minute slot. Use `npm test` at the repository root for automated coverage with simulated prices.

## Existing deployment

The `rehearsol-prices` Worker runs at `https://rehearsol-prices.themickpurple.workers.dev`. The `DB` binding in [wrangler.jsonc](wrangler.jsonc) targets the live D1 database. Use `--local` for development. The Worker requires authentication and returns HTTP 401 when opened directly.

For another Next.js host, set server-only `TRACKER_URL` to that origin and securely provision the matching `TRACKER_SECRET`. Restart or redeploy that host. No additional database or cron is needed.

## Cloudflare setup for a new environment

Use a separate D1 database for each environment. The following steps create remote resources and enable ongoing API usage. Run them from this directory in the intended Cloudflare account.

1. Run `npx wrangler@4.173.1 login`, then check the account with `npx wrangler@4.173.1 whoami`. Check `d1 list` and `deployments list` before creating resources. For a new installation run `npx wrangler@4.173.1 d1 create rehearsol-prices --no-update-config`. Set the database ID on the existing `DB` binding in [wrangler.jsonc](wrangler.jsonc). Keep a single binding.
2. Apply the schema with `npx wrangler@4.173.1 d1 migrations apply rehearsol-prices --remote`.
3. Use the prompts for `npx wrangler@4.173.1 secret put COINGECKO_API_KEY` and `npx wrangler@4.173.1 secret put TRACKER_SECRET`. Use a new high-entropy shared secret for this environment. Allow creation of the Worker if prompted.
4. Run `npx wrangler@4.173.1 deploy`. Configure Next.js with the deployed HTTPS origin as `TRACKER_URL` and matching `TRACKER_SECRET`. Restart or redeploy Next.js.
5. Open a practice portfolio and wait for a live price. An empty registry makes no provider calls. Close the app and check for multiple [scheduled runs](https://developers.cloudflare.com/workers/configuration/cron-triggers/) with the commands below. Consecutive slots should differ by 240,000 milliseconds. Reopen after at least two successful runs and check Home and Compare for prices inside the gap. Collection cannot backfill earlier gaps.

```sh
npx wrangler@4.173.1 d1 execute rehearsol-prices --remote --command "SELECT count(*) AS mints FROM registry"
npx wrangler@4.173.1 d1 execute rehearsol-prices --remote --command "SELECT slot, datetime(observed/1000,'unixepoch') AS observed_utc FROM snapshots ORDER BY slot DESC LIMIT 5"
```

To pause collection, remove the cron trigger in Cloudflare or deploy with `triggers.crons` set to an empty array. A later deploy with the original schedule restores it. Removing the Next.js connection alone leaves the Worker running.

## Recover chart prices

From the repository root with Node 24, audit all registered mints with the read-only command below. This uses the configured Worker and never reads browser portfolios. The authenticated Worker routes are private to operators.

```sh
node --env-file=.env.local tracker/audit.mjs
```

The report covers 24 hours of completed four-minute slots. `missing` counts absent prices in existing snapshots since registration. Skipped collector runs are reported separately after the first available slot. For legacy mints migration 0003 uses the first known price, or the whole window when there has never been a price.

At minute 17 of each UTC hour, the Worker checks all active mints and tries up to four with missing data, least recently attempted first. It waits six hours before retrying a mint. Each attempt uses one [historical chart request](https://docs.coingecko.com/reference/contract-address-market-chart) and, if empty or unavailable, one [onchain candle request](https://docs.coingecko.com/reference/token-ohlcv-token-address). Only completed five-minute candles with positive volume qualify. Scheduled recovery uses at most 192 CoinGecko requests per day. With production approval, append `--recover` to run one extra batch under the same cooldown.

The four-minute collector retries missing core coins through [CoinGecko Simple Price](https://docs.coingecko.com/reference/simple-price). For up to five missing non-core tokens per run, it requests one [Jupiter batch](https://developers.jup.ag/docs/price) and checks each [Solana block time](https://solana.com/docs/rpc/http/getblocktime). Unavailable or stale quotes leave gaps. These supplemental quotes use the chart table only.

Append `--probe` to the audit command to check fallback availability from the Worker without writing prices. The default [PublicNode mainnet RPC](https://solana.publicnode.com/) receives only block numbers. The optional Worker secret `SOLANA_RPC_URL` overrides it.

For a one-off manual import of a [core symbol](../lib/tokens.ts), generate and inspect the SQL before applying it.

```sh
node --env-file=.env.local tracker/recover.mjs USDC > /tmp/rehearsol-usdc.sql
cd tracker
npx wrangler@4.173.1 d1 execute rehearsol-prices --local --file /tmp/rehearsol-usdc.sql
```

Use `--remote` only with production approval. The generator uses one [historical chart request](https://docs.coingecko.com/reference/coins-id-market-chart) per coin. The import matches existing snapshots to the latest preceding sample under five minutes old and skips existing prices. Repeating it preserves prior results. Only chart requests opt in. Deleting a snapshot also removes its estimates.

## Limits and data

- Next.js registers up to 96 priced practice and opening mints per browser request. D1 stores each mint and its last registration day. Registrations expire after 90 days without renewal. There are 1,000 shared slots. New mints beyond capacity wait for space and another registration.
- Budget 10,800 calls per 30 days per 100 registered mints rounded up, plus at most 10,800 total for the shared fallback. Monitor [provider usage](https://docs.coingecko.com/reference/api-usage), [Worker CPU](https://developers.cloudflare.com/workers/platform/limits/) and [D1 reads and storage](https://developers.cloudflare.com/d1/platform/pricing/).
- The Worker merges successful batches into one D1 row per run. Hourly cleanup keeps full detail for seven days, then the first snapshot per UTC hour through 90 days, then one per UTC day.
- Times describe price observations. CoinGecko may omit last-trade times. When present, trades five minutes old or older are excluded. Onchain prices may differ from foreground prices sourced from other markets.
- The browser requests mints and a rounded time range. The tracker has no wallet addresses, portfolio IDs, quantities, notes or fills. Practice chart overlays require known holdings. Wallet observations stay local. For missing journal checks the browser separately looks up both trade mints, including sold assets. Only a retained snapshot with both prices in the five-minute window qualifies. Registration delays, collection gaps and hourly or daily compaction can leave checks unavailable.

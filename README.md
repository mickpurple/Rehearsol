# ![Rehearsol — What if you traded differently?](design/brand/banner.png)

**[Try Rehearsol live at rehearsol.mick.cx](https://rehearsol.mick.cx)**

Practice Solana trades with live quotes, then compare each decision with holding. Start with a virtual budget or make a practice copy of a public wallet.

<img src="docs/welcome.png" width="32%" alt="Start with a virtual balance or mirror a wallet"> <img src="docs/home.png" width="32%" alt="Practice balance and holdings"> <img src="docs/review-wallet.png" width="32%" alt="Practice compared with a linked wallet">

Screenshots use simulated prices, holdings and trades. Review also compares practice with [holding](docs/review-holding.png) or [another practice portfolio](docs/review-portfolios.png).

See the [architecture guide](docs/architecture.md) for the module map and the [brand guide](design/brand/README.md) for logos and demo artwork.

## Run locally

Use Node.js 24 and npm. From the project root, run the following commands.

```sh
npm ci
npm run dev -- --port 3210
```

Open [Rehearsol](http://127.0.0.1:3210). Internet access is required for live data. Public endpoints work without credentials and may throttle requests. For higher limits copy `.env.example` to `.env.local`, set any optional server variables and restart Next.js. Never paste credentials into the app. Never commit local secrets.

| Variable          | Purpose                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| COINGECKO_API_KEY | Optional CoinGecko API access                                                                                                                                                                                 |
| SITE_URL          | Build-time origin for the canonical URL and social previews. Falls back to `VERCEL_PROJECT_PRODUCTION_URL`, then `VERCEL_URL`, then `http://localhost:3000`. |
| COINGECKO_PLAN    | Set to `pro` for Analyst or `demo` for a Demo key                                                                                                                                                             |
| JUPITER_API_KEY   | Optional quote and token data access                                                                                                                                                                          |
| SOLANA_RPC_URL    | Optional mainnet RPC endpoint                                                                                                                                                                                 |
| HELIUS_API_KEY    | Optional server-only [Helius Wallet API](https://www.helius.dev/docs/wallet-api/history) key for My wallet chart recovery. Requires tracker history. |
| AI_PROVIDER       | Mentor provider, either `openai` (default) or `groq`                                                                                                                                                          |
| AI_MODEL          | Leave blank for the provider default, [`gpt-6-luna`](https://developers.openai.com/api/docs/models/gpt-6-luna) on OpenAI or [`openai/gpt-oss-120b`](https://console.groq.com/docs/structured-outputs) on Groq |
| OPENAI_API_KEY    | Server key for OpenAI explanations                                                                                                                                                                            |
| GROQ_API_KEY      | Server key for Groq explanations                                                                                                                                                                              |
| TRACKER_URL       | Optional [Cloudflare price Worker](tracker/README.md) origin                                                                                                                                                  |
| TRACKER_SECRET    | Shared secret between Next.js and the price Worker                                                                                                                                                            |

To switch to Groq, set `AI_PROVIDER=groq`, clear `AI_MODEL`, add `GROQ_API_KEY` in `.env.local` and restart Next.js. Custom models must support strict JSON schema output on the selected provider’s API.

Run `npm test` for portfolio and session checks, `npm run check` for types, and `npm run build` followed by `npm start` for a local production build.

## Deploy the frontend

1. Push the project to GitHub with the new source files, tests, lockfile and `.env.example`. Keep local environment files, credentials and build artifacts out of Git. [Import the repository in Vercel](https://vercel.com/docs/git/vercel-for-github) at the project root with the Next.js preset and Node 24. The app needs server routes.
2. Set [server environment variables](https://vercel.com/docs/environment-variables) for Production before deploying. Use the table above for the providers you want. For existing history, set `TRACKER_URL` to `https://rehearsol-prices.themickpurple.workers.dev` and supply the matching `TRACKER_SECRET` securely. Leave both unset in previews to keep them separate from the live registry. No Worker deployment or D1 migration is needed.
3. Before exposing paid credentials, configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for one shared [Upstash Redis REST](https://upstash.com/docs/redis/features/restapi) database and set `REQUIRE_SHARED_QUOTA=true`. Use an HTTPS Upstash endpoint and a token with write and script access. Without these settings limits apply only within each running instance. A required or partially configured quota store that cannot be reached blocks new provider calls. Review [the limits](lib/quota.ts) against provider plans and set provider spending caps separately.
4. Connect `rehearsol.mick.cx` to the Vercel project and set `SITE_URL=https://rehearsol.mick.cx` in Production before building. For another deployment, use its public origin. Redeploy after changing environment variables.
5. Open [Rehearsol](https://rehearsol.mick.cx) in a fresh browser profile. Check that the canonical link and `og:url` point to the homepage and that `og:image` and `twitter:image` load from the same domain. Run `node --experimental-strip-types tests/history.live.mjs https://rehearsol.mick.cx` to verify recent SOL and USDC history. This check only reads history. Browser portfolios stay on their original origin.

## Try the flow

1. On first launch, choose **Start with virtual money**. The default $1,000 or your chosen budget converts once to virtual USDC at the first live rate. Alternatively, choose **Mirror my wallet**, review the supported balances and tap **Copy to practice**. Either choice creates one practice portfolio. Returning users go straight to Home.
2. Choose **Practice trade** and select SOL. Optionally expand [Add trade intent](docs/intent.png) to pick a reason or add a private note before reviewing the quote. Confirm the virtual buy and choose **Review** or **View trade** in the confirmation. Open the position to sell part of it. Tap **Profit & loss** on Home to see portfolio weights, realized gains from sales and unrealized changes on open positions. Tap a row for its average cost.
3. In **Explore**, search by name, symbol or Solana mint. **New** shows tokens in recently created pools. A token can predate its pool. Sort by price change, volume or liquidity. Tap the star on a token page to save it to **Watchlist** for later trades.
4. Open **Review**. Tap the **If held** row to inspect your starting quantities. Open a recent trade under **Your decisions** or tap **See all** for the full list. The history icon also opens Trades.
5. Open **Practice balance → Watch a wallet**. Paste a public Solana address or use Phantom. **Copy to practice** creates a separate portfolio from supported balances. Open **Review** on the copy to see **My wallet** by default.
6. To try another idea, tap the balance label on Home and choose **Create portfolio**. Switch from the same menu. Explore and token pages trade in your last active practice portfolio, even when opened from the watched wallet. With multiple portfolios you can change the destination before reviewing a quote.
7. Open **Review → Portfolio** to choose a second portfolio without changing where you trade. Use **Settings → Manage portfolios** to rename, reset or delete a portfolio. At least one practice portfolio remains.

## Practice mentor

Amber warnings and lilac insights appear automatically. Tap to expand an explanation and reflection question. The app calculates the numbers locally. A projected position of at least 30% or a quote at least 2% below the market value of the input triggers a warning. These are display thresholds for practice.

Expanding a card can send the topic, trade side, selected reason category and relative outcome to the configured provider. The mentor request excludes notes, token details, balances and wallet addresses. AI explanations are labelled. Without a key or a usable response, the app shows a built-in explanation. Trading never waits for the model.

New trades save entry conditions in this browser. The app compares both sides after 1 hour, 24 hours and 7 days. When you return, it can recover missing checks from shared observations, even after a sale. Both prices must be available in the same snapshot within five minutes starting at the target. Gaps in collection and reduced detail after seven days can leave checks missing. Each portfolio has its own journal. Resetting or deleting a portfolio clears its journal.

Open a trade to see whether it went from ahead of holding to behind, or the reverse, between its first and latest recorded checks. For a sale tagged **Reducing exposure**, the mentor highlights the change in portfolio share when available.

The trade history under **Review → See all** looks for repeated outcomes among at least five buys or five sales at the same checkpoint. It can group trades by your chosen reason and flag early leads that faded. Missing checks are excluded.

## Reading results

Practice P&L uses weighted average cost in USD. Copied assets start at their value when copied. Older sessions without cost records start their breakdown at the first fully priced snapshot. Home shows the current balance and its dollar and percentage change over the selected period.

- **If held** shows how much practice gained or lost over the selected period relative to keeping your starting quantities. Tap either balance to inspect holdings.
- **Portfolio** compares two practice portfolios using percentage returns from their earliest shared observation in the selected period. The gap is in percentage points. The mentor can highlight different token weights or the largest observed fall from a prior high over that period.
- **Trades** compares what you received with what you gave up. For example, if you sold 1 SOL for 120 USDC and those amounts are worth $130 and $120 today, the sale is $10 behind holding. Each comparison ignores later trades. Use **Profit & loss** for the combined result.
- **My wallet** compares the dollar change in practice with the change in the watched wallet, including deposits and withdrawals. For both My wallet and If held, **All** shows the current dollar difference between balances.

Risk notes flag reported liquidity below $100,000, 24-hour volume below $10,000, price moves of at least 20% in either direction and missing data. These are app thresholds. They cannot establish token legitimacy or guarantee a swap route. Check the mint before comparing tokens with similar names.

## How CoinGecko API is used

[Data by CoinGecko API](https://www.coingecko.com/en/api). The server uses simple prices for the starter markets and USDC conversion, plus market charts for token history. CoinGecko Onchain and public GeckoTerminal provide Solana pool discovery, mint search, token prices, pool reserves, trading volume and hourly or daily pool candles. Jupiter supplies additional price and search coverage if those public endpoints are unavailable. Quotes use Jupiter Swap with no taker specified. No transaction is constructed or submitted by the app.

Market prices refresh about every 65 seconds and wallet reads every two minutes. The small charts on Home and Explore show 24-hour trends. Token charts open on **1H**. Choose **1H**, **24H**, **7D**, **30D** or **90D** to see a fixed time window and the percentage change from its first available price to the current price. Short histories leave blank space before the first price. Only the selected range loads and refreshes, every 5, 5, 15, 30 or 60 minutes respectively. Pool charts show closing prices labelled by the start of each interval. New or thinly traded tokens can have shorter histories or gaps.

Home and Review open on **All** until recorded readings span at least an hour, then default to **1H**. Refreshes keep your selected range. The **1H**, **24H**, **7D** and **30D** tabs show the full time window, leaving space before the first reading. **All** fits the available history. Period changes start at the first recorded reading in the window. Review needs readings for both sides at the same time. Tap, drag or focus the chart and use arrow keys to inspect times and values.

Home and Review charts start from observations saved in this browser. The optional [Cloudflare tracker](tracker/README.md) collects shared token prices every four minutes. On reopening, the browser uses local fills to value practice holdings during gaps. Missing prices or incomplete trade history can still leave breaks. Current wallet balances require live wallet reads. Review draws a solid line for practice and a dashed line for the selected benchmark.

## How Solana is used

Next.js routes read native SOL and SPL and Token-2022 accounts from Solana mainnet RPC. The app combines wrapped and native SOL. It checks starter assets and up to 12 additional wallet mints, prioritizing copied tokens on refresh. The omitted count includes assets outside this limit or without usable data. Staking accounts, DeFi positions and NFTs are not valued separately.

If a wallet refresh fails or a copied holding loses its price or token details, the Wallet comparison and mirroring pause. Retry the refresh to resume. The independent practice portfolio stays available.

The wallet address is sent to the app server and RPC for read-only balance requests. Token mints and searches go to market providers. Supported token images may load directly from provider CDNs. No private key, recovery phrase or signature is required.

### Recovering My wallet history

With `HELIUS_API_KEY`, `TRACKER_URL` and `TRACKER_SECRET` configured on the Next.js server, open **Review → My wallet** after a break longer than five minutes. When the chart has historical price samples, the server can send the public address to Helius to read balance changes. There is no scheduled wallet history polling. The browser shares verified changes across tabs and portfolio copies. Switching or removing the watched address clears this cache. Cloudflare receives no wallet addresses, balances, transactions or wallet-specific mint lists.

For older gaps the browser works backwards from a complete wallet read and checks the result against the token quantities originally copied. It can also use a saved wallet snapshot as the opening balance. Dollar totals alone are insufficient. Missing prices, ambiguous times, omitted holdings, incomplete history and provider limits can leave gaps. Only the Review chart uses these estimates. Live totals, trades, P&L and journal checks stay unchanged.

[Helius history](https://www.helius.dev/docs/wallet-api/history) costs 100 credits per page of up to 100 transactions, even for an unchanged wallet. The app requests up to three pages per batch within a 30-day lookback. It caps attempts at [two per second](https://www.helius.dev/docs/billing/rate-limits), 12 per minute and 250 per UTC day. Configure [shared quotas](#deploy-the-frontend) to enforce these limits across instances. Other uses of the key draw from the same plan.

## Using multiple tabs

Tabs on the same site in one browser profile share saved portfolios, the watchlist, recent tokens and one watched wallet. Each open tab keeps its own selected portfolio. Trade confirmation checks the latest available balance and waits for the save to complete. If another tab traded while a reset or deletion was open, reopen the portfolio to review the change.

Existing saves migrate automatically to IndexedDB. Reload tabs running an older version before trading. Each portfolio retains up to 150 virtual fills and 720 observations. Clearing site data removes these local records. There is no cloud backup.

## Current boundaries

Practice trades use a 20-second quote window and omit blockchain fees and post-quote execution changes. Token prices, routes and charts can be unavailable independently. The app cannot move real funds or schedule purchases. There is no account service. The [price Worker](tracker/README.md) is deployed separately from Next.js. D1 storage is limited to a shared mint registry and price history. See [deployment settings](#deploy-the-frontend) for shared request limits.

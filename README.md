# RehearSOL

Practice Solana trades with live quotes, then compare each decision with holding. Start with a virtual budget or make a practice copy of a public wallet.

<img src="docs/home.png" width="30%" alt="Practice portfolio and insight"> <img src="docs/explore.png" width="30%" alt="Solana token discovery"> <img src="docs/quote.png" width="30%" alt="Jupiter practice buy review">

<img src="docs/compare.png" width="30%" alt="Practice compared with holding"> <img src="docs/trades.png" width="30%" alt="Practice trade history"> <img src="docs/trade.png" width="30%" alt="One sale compared with keeping SOL">

<img src="docs/portfolios.png" width="30%" alt="Portfolio switcher"> <img src="docs/token-holdings.png" width="30%" alt="Practice and watch-only token holdings"> <img src="docs/portfolio-comparison.png" width="30%" alt="Two practice portfolios over a shared observation period">

These screenshots show the local app with simulated market prices and a sample quote.

See the [architecture guide](docs/architecture.md) for the module map, how a trade reaches the chart, and suggested improvements.

## Run locally

Use Node.js 24 and npm. From the project root, run the following commands.

```sh
npm ci
npm run dev -- --port 3210
```

Open [RehearSOL](http://127.0.0.1:3210). Internet access is required for live data. Public endpoints work without credentials and may throttle requests. For higher limits copy `.env.example` to `.env.local`, set any optional server variables and restart Next.js. Never paste credentials into the app. Never commit local secrets.

| Variable          | Purpose                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| COINGECKO_API_KEY | Optional CoinGecko API access                                                                                                                                                                                 |
| COINGECKO_PLAN    | Set to `pro` for Analyst or `demo` for a Demo key                                                                                                                                                             |
| JUPITER_API_KEY   | Optional quote and token data access                                                                                                                                                                          |
| SOLANA_RPC_URL    | Optional mainnet RPC endpoint                                                                                                                                                                                 |
| AI_PROVIDER       | Mentor provider, either `openai` (default) or `groq`                                                                                                                                                          |
| AI_MODEL          | Leave blank for the provider default, [`gpt-6-luna`](https://developers.openai.com/api/docs/models/gpt-6-luna) on OpenAI or [`openai/gpt-oss-120b`](https://console.groq.com/docs/structured-outputs) on Groq |
| OPENAI_API_KEY    | Server key for OpenAI explanations                                                                                                                                                                            |
| GROQ_API_KEY      | Server key for Groq explanations                                                                                                                                                                              |
| TRACKER_URL       | Optional [Cloudflare price Worker](tracker/README.md) origin                                                                                                                                                  |
| TRACKER_SECRET    | Shared secret between Next.js and the price Worker                                                                                                                                                            |

To switch to Groq, set `AI_PROVIDER=groq`, clear `AI_MODEL`, add `GROQ_API_KEY` in `.env.local` and restart Next.js. Custom models must support strict JSON schema output on the selected provider’s API.

Run `npm test` for portfolio and session checks, `npm run check` for types, and `npm run build` followed by `npm start` for a local production build.

## Try the flow

1. The default $1,000 budget converts once to virtual USDC at the current rate. Use **Edit balance** on Home or open **Settings → Manage portfolios** to reset a specific portfolio.
2. Choose **Practice trade** and select SOL. Optionally expand [Add trade intent](docs/intent.png) to pick a reason or add a private note before reviewing the quote. Confirm the virtual buy. Open the position to sell part of it. Tap **Profit & loss** on Home to see portfolio weights, realized gains from sales and unrealized changes on open positions. Tap a row for its average cost.
3. In **Explore**, search by name, symbol or Solana mint. **New** shows tokens in recently created pools. A token can predate its pool. Sort by price change, volume or liquidity. Tap the star on a token page to save it to **Watchlist** for later trades.
4. Open **Compare → Portfolio** to see what changed. Tap the **If held** balance card to inspect your starting quantities. Under **Trades**, open a buy or sale to see both sides at current prices. The history icon also opens Trades.
5. Open **Practice balance → Watch a wallet**. Paste a public Solana address or use Phantom. **Copy to practice** creates a separate portfolio from supported balances. Open **Compare → Wallet** to track the difference.
6. To try another idea, tap the balance label on Home and choose **Create portfolio**. Switch from the same menu. Explore and token pages trade in your last active practice portfolio, even when opened from the watched wallet. With multiple portfolios you can change the destination before reviewing a quote.
7. Open **Compare → Portfolio** and tap the **If held** selector above the chart to choose a second portfolio. Use **Settings → Manage portfolios** to rename, reset or delete a portfolio. At least one practice portfolio remains.

## Practice mentor

Amber warnings and lilac insights appear automatically. Tap to expand an explanation and reflection question. The app calculates the numbers locally. A projected position of at least 30% or a quote at least 2% below the market value of the input triggers a warning. These are display thresholds for practice.

Expanding a card can send the topic, trade side, selected reason category and relative outcome to the configured provider. The mentor request excludes notes, token details, balances and wallet addresses. AI explanations are labelled. Without a key or a usable response, the app shows a built-in explanation. Trading never waits for the model.

New trades save entry conditions in this browser. The app compares both sides after 1 hour, 24 hours and 7 days. When you return, it can recover missing checks from shared observations, even after a sale. Both prices must be available in the same snapshot within five minutes starting at the target. Gaps in collection and reduced detail after seven days can leave checks missing. Each portfolio has its own journal. Resetting or deleting a portfolio clears its journal.

Compare → Trades looks for repeated outcomes among at least five buys or five sales at the same checkpoint. It can group trades by your chosen reason and flag early leads that faded. Missing checks are excluded.

## Reading results

Practice P&L uses weighted average cost in USD. Copied assets start at their value when copied. Older sessions without cost records start their breakdown at the first fully priced snapshot. The original balance change stays on Home.

- **Portfolio** compares practice with keeping the starting quantities at today’s prices. The headline percentage uses the value of those unchanged holdings today. The two cards show changes since the start.
- **Two practice portfolios** use percentage returns from the earliest saved observation they share. The gap is in percentage points. The mentor can highlight different token weights or the largest observed fall from a prior high over that period.
- **Trades** compares what you received with what you gave up. For example, if you sold 1 SOL for 120 USDC and those amounts are worth $130 and $120 today, the sale is $10 behind holding. Each comparison ignores later trades. Use **Profit & loss** for the combined result.
- **Wallet** compares practice with the current watched balance, including later deposits and withdrawals.

Risk notes flag reported liquidity below $100,000, 24-hour volume below $10,000, price moves of at least 20% in either direction and missing data. These are app thresholds. They cannot establish token legitimacy or guarantee a swap route. Check the mint before comparing tokens with similar names.

## How CoinGecko API is used

[Data by CoinGecko API](https://www.coingecko.com/en/api). The server uses simple prices for the starter markets and USDC conversion, plus market charts for token history. CoinGecko Onchain and public GeckoTerminal provide Solana pool discovery, mint search, token prices, pool reserves, trading volume and hourly or daily pool candles. Jupiter supplies additional price and search coverage if those public endpoints are unavailable. Quotes use Jupiter Swap with no taker specified. No transaction is constructed or submitted by the app.

Market prices refresh about every 65 seconds and wallet reads every two minutes. The small charts on Home and Explore show 24-hour trends. Open a token to inspect **24H**, **7D**, **30D** or **90D** prices. Only the selected range loads and refreshes, every 5, 15, 30 or 60 minutes respectively. Pool charts show closing prices labelled by the start of each interval. New or thinly traded tokens can have shorter histories or gaps.

Choose **24H**, **7D**, **30D** or **All** on Home and Compare portfolio charts. Tap, drag or focus the chart and use arrow keys to inspect recorded times and values. Ranges zoom the available history. Totals and the starting point for returns stay the same.

Home bars and Compare lines start from observations saved in this browser. The optional [Cloudflare tracker](tracker/README.md) collects shared token prices every four minutes. On reopening, the browser uses local fills to value practice holdings during gaps. Missing prices or incomplete trade history can still leave breaks. Wallet balances require live wallet reads. Compare draws a solid line for practice and a dashed line for the selected benchmark.

## How Solana is used

Next.js routes read native SOL and SPL and Token-2022 accounts from Solana mainnet RPC. The app combines wrapped and native SOL. It checks starter assets and up to 12 additional wallet mints, prioritizing copied tokens on refresh. The omitted count includes assets outside this limit or without usable data. Staking accounts, DeFi positions and NFTs are not valued separately.

If a wallet refresh fails or a copied holding loses its price or token details, the Wallet comparison and mirroring pause. Retry the refresh to resume. The independent practice portfolio stays available.

The wallet address is sent to the app server and RPC for read-only balance requests. Token mints and searches go to market providers. Supported token images may load directly from provider CDNs. No private key, recovery phrase or signature is required.

## Using multiple tabs

Tabs on the same site in one browser profile share saved portfolios, the watchlist, recent tokens and one watched wallet. Each open tab keeps its own selected portfolio. Trade confirmation checks the latest available balance and waits for the save to complete. If another tab traded while a reset or deletion was open, reopen the portfolio to review the change.

Existing saves migrate automatically to IndexedDB. Reload tabs running an older version before trading. Each portfolio retains up to 150 virtual fills and 720 observations. Clearing site data removes these local records. There is no cloud backup.

## Current boundaries

Practice trades use a 20-second quote window and omit blockchain fees and post-quote execution changes. Token prices, routes and charts can be unavailable independently. The app cannot move real funds or schedule purchases. There is no account service. The [price Worker](tracker/README.md) is deployed separately from Next.js. D1 storage is limited to a shared mint registry and price history. Add request quotas before exposing paid API access publicly.

# RehearSOL

A mobile-first Solana practice portfolio. Set a virtual budget, search by name or mint, try trades with current quotes, or copy a public wallet and compare the two portfolios from that moment forward.

<img src="docs/home.png" width="30%" alt="Practice balance and current SOL price"> <img src="docs/explore.png" width="30%" alt="Solana token discovery"> <img src="docs/quote.png" width="30%" alt="Jupiter practice buy review">

These screenshots show the local app with simulated market prices and a sample quote.

See the [architecture guide](docs/architecture.md) for the module map, how a trade reaches the chart, and suggested improvements.

## Run locally

Use Node.js 24 and npm. From the project root, run the following commands.

```sh
npm ci
npm run dev -- --port 3210
```

Open [RehearSOL](http://127.0.0.1:3210). Internet access is required for live data. Public endpoints work without credentials and may throttle requests. For higher limits copy `.env.example` to `.env.local`, set any optional server variables and restart Next.js. Never paste credentials into the app. Never commit local secrets.

| Variable | Purpose |
| --- | --- |
| COINGECKO_API_KEY | Optional CoinGecko API access |
| COINGECKO_PLAN | Set to `pro` for Analyst or `demo` for a Demo key |
| JUPITER_API_KEY | Optional quote and token data access |
| SOLANA_RPC_URL | Optional mainnet RPC endpoint |

Run `npm test` for portfolio and session checks, `npm run check` for types, and `npm run build` followed by `npm start` for a local production build.

## Try the flow

1. The default $1,000 budget converts once to virtual USDC at the current rate. Use **Edit balance** on Home or reset it in Settings.
2. Choose **Practice trade**, select SOL and review a quote. Confirm the virtual buy. Open the position to sell part of it. Tap **Profit & loss** on Home to see portfolio weights, realized gains from sales and unrealized changes on open positions. Tap a row for its average cost.
3. In **Explore**, search by name, symbol or Solana mint. **New** shows tokens in recently created pools. A token can predate its pool. Sort by price change, volume or liquidity. Tap the star on a token page to save it to **Watchlist** for later trades and plans.
4. In **Plans**, schedule a practice buy. The app checks for due plans while visible and on return. It attempts one current quote for each due plan and advances to the next future slot after a fill. Missed intervals are skipped. A missing quote or insufficient USDC leaves the plan due. Pause and resume to start a new interval.
5. Open the **Practice balance** menu and choose **Watch only**. Paste a public Solana address or use the Phantom browser extension. **Copy to practice** shows the supported balance before replacing practice trades, holdings and plans. Copying creates an independent portfolio. Return to Compare after a practice trade or wallet change.

## Reading results

Practice P&L uses weighted average cost in USD. Copied assets start at their value when copied. Older sessions without cost records start their breakdown at the first fully priced snapshot. The original balance change stays on Home.

Compare shows both current balances, including any transfers. **What if you just held?** reprices the starting quantities at current prices. The practice difference measures how trades changed the outcome relative to leaving those quantities alone, independent of later wallet activity.

Risk notes flag reported liquidity below $100,000, 24-hour volume below $10,000, price moves of at least 20% in either direction and missing data. These are app thresholds. They cannot establish token legitimacy or guarantee a swap route. Check the mint before comparing tokens with similar names.

## How CoinGecko API is used

[Data by CoinGecko API](https://www.coingecko.com/en/api). The server uses simple prices for the starter markets and USDC conversion, plus market charts for 24-hour trends. CoinGecko Onchain and public GeckoTerminal provide Solana pool discovery, mint search, token prices, pool reserves, trading volume and hourly pool candles. Jupiter supplies additional price and search coverage if those public endpoints are unavailable. Quotes use Jupiter Swap with no taker specified. No transaction is constructed or submitted by the app.

Market prices refresh about every 65 seconds, wallet reads every two minutes and token charts every five minutes while open. The small charts on Home and Explore show 24-hour market trends where available. Home bars and Compare lines use observations saved in this browser. A gap means more than five minutes passed between observations. Compare draws a solid line for practice and a dashed line for the watched wallet. Deposits and withdrawals affect the difference between portfolios.

## How Solana is used

Next.js routes read native SOL and SPL and Token-2022 accounts from Solana mainnet RPC. The app combines wrapped and native SOL. It checks starter assets and up to 12 additional wallet mints, prioritizing copied tokens on refresh. The omitted count includes assets outside this limit or without usable data. Staking accounts, DeFi positions and NFTs are not valued separately.

If a wallet refresh fails or a copied holding loses its price or token details, Compare and mirroring pause. Retry the refresh to resume. The independent practice portfolio stays available.

The wallet address is sent to the app server and RPC for read-only balance requests. Token mints and searches go to market providers. Supported token images may load directly from provider CDNs. No private key, recovery phrase or signature is required. Wallet snapshots, up to 150 virtual fills, 720 portfolio observations and plans are stored in browser local storage. Use one active tab for practice. Clearing site data resets this state.

## Current boundaries

Practice trades use a 20-second quote window and omit blockchain fees and post-quote execution changes. Token prices, routes and charts can be unavailable independently. The app cannot move real funds or automate purchases in the background. There is no server-side account, database or production deployment. Add request quotas before exposing paid API access publicly.

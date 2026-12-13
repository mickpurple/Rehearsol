# RehearSOL

A mobile-first Solana practice portfolio. Set a virtual budget, search by name or mint, try trades with current quotes, or copy a public wallet and compare the two portfolios from that moment forward.

<img src="docs/home.png" width="30%" alt="Practice balance and current SOL price"> <img src="docs/explore.png" width="30%" alt="Solana token discovery"> <img src="docs/quote.png" width="30%" alt="Jupiter practice buy review">

These screenshots are from a local test session. The quote uses a custom $1,500 practice budget.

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

1. The default $1,000 budget converts once to virtual USDC at the current rate. Change the amount on Home or reset it in Settings.
2. Choose **Practice trade**, select SOL and review a quote. Confirm the virtual buy. Open the position to sell part of it. History and positions persist on this browser.
3. In **Explore**, search for a name, symbol or Solana mint, or view trending tokens. Check the mint before comparing tokens with similar names. A price alone does not guarantee a swap route.
4. In **Plans**, schedule a practice buy. The app checks for due plans while visible and on return. It attempts one current quote for each due plan and advances to the next future slot after a fill. Missed intervals are skipped. A missing quote or insufficient USDC leaves the plan due. Pause and resume to start a new interval.
5. **Real money** is watch-only. Paste a public Solana address or use the Phantom browser extension. **Mirror into practice** shows the supported balance before replacing practice trades, holdings and plans. Copying creates an independent portfolio. Return to Compare after a practice trade or wallet change.

## How CoinGecko API is used

[Data by CoinGecko API](https://www.coingecko.com/en/api). The server uses simple prices for the starter markets and USDC conversion, plus market charts for 24-hour trends. CoinGecko Onchain and public GeckoTerminal provide Solana pool discovery, mint search, token prices, pool reserves, trading volume and hourly pool candles. Jupiter supplies additional price and search coverage if those public endpoints are unavailable. Quotes use Jupiter Swap with no taker specified. No transaction is constructed or submitted by the app.

Market prices refresh about every 65 seconds, wallet reads every two minutes and token charts every five minutes while open. Chart dots interpolate observed samples. The initial chart is labelled SOL. Portfolio charts use observations collected in this browser, with no historical replay. The comparison is a difference in marked holdings, including external deposits and withdrawals. It is not a cash-flow-adjusted investment return.

## How Solana is used

Next.js routes read native SOL and SPL and Token-2022 accounts from Solana mainnet RPC. The app combines wrapped and native SOL. It checks the starter assets and up to 12 additional wallet mints, showing the count omitted for unavailable pricing or metadata. It does not value staking accounts, DeFi positions or NFTs separately. A copied token with a missing price can temporarily block comparison.

The wallet address is sent to the app server and RPC for read-only balance requests. Token mints and searches go to market providers. Supported token images may load directly from provider CDNs. No private key, recovery phrase or signature is required. Wallet snapshots, up to 150 virtual fills, 720 portfolio observations and plans are stored in browser local storage. Use one active tab for practice. Clearing site data resets this state.

## Current boundaries

Practice trades use a 20-second quote window and omit blockchain fees and post-quote execution changes. Token prices, routes and charts can be unavailable independently. The app cannot move real funds or automate purchases in the background. There is no server-side account, database or production deployment. Add request quotas before exposing paid API access publicly.

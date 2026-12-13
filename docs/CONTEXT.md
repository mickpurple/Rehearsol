# Project context

RehearSOL is the working name for a mobile-first Solana practice portfolio in the Superteam × CoinGecko Long Tail hackathon’s Consumer Apps track. It serves beginners and holders who find trading apps overwhelming. Keep Practice (lilac) and Watch only (mint) easy to distinguish. Discovery covers established and long-tail tokens where data is available.

## Architecture

- **Client** — Next.js 16 App Router, React 19 and strict TypeScript. [app/page.tsx](../app/page.tsx) composes navigation and portfolio hooks, one screen and one dialog at a time. Shared controls live in `app/_components/`. [The layout](../app/layout.tsx) loads local Plus Jakarta Sans and Geist fonts, global styles and the market, screen and dialog stylesheets. Use `@/` for root imports.
- **State** — [use-session.ts](../app/_hooks/use-session.ts) stores the wallet snapshot, positions, plans, 150 latest fills and up to 720 observations in browser local storage under `rehearsol.v1`. Navigation, drafts and price responses are transient. There is no account service, database or background worker.
- **Server** — [Route handlers](../app/api) mediate provider requests. Market, discovery and chart routes use CoinGecko, CoinGecko Onchain or GeckoTerminal, with Jupiter supplementing search and prices. Keep CoinGecko attribution visible. Quotes use Jupiter Swap without a taker. Public addresses from manual entry or Phantom go to the server and Solana mainnet RPC. The app never signs or submits transactions.

## Portfolio rules

- Key holdings by mint. In [tokens.ts](../lib/tokens.ts), `USD` denotes USDC. The [wallet route](../app/api/wallet/route.ts) combines native and wrapped SOL under `SOL`. The first live USDC price converts the configurable starting budget (default $1,000) once.
- Apply async results to the latest session. Manual trades and recurring buys share [settle](../lib/session.ts) and [portfolio math](../lib/portfolio.ts). Quotes expire after 20 seconds. Simulations exclude network fees and subsequent price changes.
- [Practice analysis](../lib/analysis.ts) tracks USD costs, realized results and opening quantities by mint. Resetting or copying replaces that ledger. The local [watchlist and five recent tokens](../lib/discovery.ts) survive both actions.
- Mirroring replaces practice holdings, history and plans. Disconnecting preserves the independent practice portfolio. [Wallet selection](../lib/wallet.ts) prioritizes copied mints within 12 non-core slots. [Dashboard calculations](../lib/dashboard.ts) separate raw balances from display rows and skip paired samples during incomplete or failed refreshes.

## Development

Use Node.js 24 and npm. Run `npm ci`, then `npm run dev -- --port 3210`. Live data requires internet access. Optional server configuration is listed in [the environment example](../.env.example) and [README](../README.md#run-locally).

Run `npm run check`, `npm test` and `npm run build`. No lint script is configured.

See the [module map](architecture.md), [progress](PROGRESS.md) and [decisions](DECISIONS.md).

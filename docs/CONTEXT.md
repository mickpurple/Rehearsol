# Project context

Rehearsol is a mobile-first Solana practice portfolio in the Superteam × CoinGecko Long Tail hackathon’s Consumer Apps track. It serves beginners and holders who find trading apps overwhelming. Use the [brand guide](../design/brand/README.md) and shared [Spark and Brand components](../app/_components/ui.tsx). Keep Practice (lilac) and Watch only (mint) easy to distinguish. Discovery covers established and long-tail tokens where data is available.

## Architecture

- **Client** — Next.js 16 App Router, React 19 and strict TypeScript. [app/page.tsx](../app/page.tsx) composes navigation and portfolio hooks, one screen and one dialog at a time. Shared controls live in `app/_components/`. [The layout](../app/layout.tsx) loads local Plus Jakarta Sans and Geist fonts, global styles and component stylesheets, with [responsive overrides](../app/responsive.css) last. [Screen](../app/_components/screen.tsx) shares the same controls and state across split, list and compact layouts. Use `@/` for root imports.
- **State** — [use-session.ts](../app/_hooks/use-session.ts) uses [IndexedDB transactions](../lib/book-store.ts) for all changes. Await the commit before showing success. New tabs start with the last saved selection, then keep their own selection. One watched wallet, watchlist and recent tokens are shared. Each practice retains its own positions, ledger, latest 150 fills and up to 720 observations. Navigation, drafts and price responses are transient. There is no account service or portfolio backup.
- **Background prices** — The [Cloudflare Worker](../tracker/README.md) stores observations and separate chart estimates in D1. Only `/api/history?chart=1` returns those estimates. [Chart reconstruction](../lib/history.ts) can also estimate missing XO Cash at $1 locally by exact mint. Keep estimates out of IndexedDB, live prices, wallet balances and journal checkpoints. Registry audits and recovery are private [operator commands](../tracker/audit.mjs).
- **Server** — [Route handlers](../app/api) mediate provider requests. Market, discovery and chart routes use CoinGecko, CoinGecko Onchain or GeckoTerminal, with Jupiter supplementing search and prices. Keep CoinGecko attribution visible. Quotes use Jupiter Swap without a taker. Public addresses from manual entry or Phantom go to the server and Solana mainnet RPC. The app never signs or submits transactions.
- **Wallet history** — Only Review → My wallet requests [Helius history](../app/api/wallet/history/route.ts). Cache complete wallet snapshots and [reconciled changes](../lib/wallet-history.ts) in the shared browser book. Keep chart values transient. History queries may include the fixed core set. Never derive tracker queries from watched holdings or transaction changes.
- **Quotas** — [Provider limits](../lib/quota.ts) are per instance unless [shared Redis settings](../README.md#deploy-the-frontend) are configured. Keep quota keys independent of user data. Keep the longest provider fallback chain below the 18-second browser timeout.

## Portfolio rules

- Key holdings by mint. In [tokens.ts](../lib/tokens.ts), `USD` denotes USDC. The [wallet route](../app/api/wallet/route.ts) combines native and wrapped SOL under `SOL`. The first live USDC price converts the configurable starting budget (default $1,000) once.
- Apply async results to the latest session. Explore and all token pages trade against the last active practice portfolio. Hide portfolio pickers with one practice portfolio. Only confirmed practice trades call [settle](../lib/session.ts). Quotes expire after 20 seconds. Simulations exclude network fees and subsequent price changes.
- [Practice analysis](../lib/analysis.ts) tracks USD costs, realized results and opening quantities by mint. Reset and delete target one portfolio. Keep at least one practice portfolio. The [watchlist and five recent tokens](../lib/discovery.ts) survive both actions.
- [Review](../app/_screens/review.tsx) defaults to My wallet for a linked copy and If held otherwise. Both keep the full practice timeline when benchmark values are missing. Portfolio [compares returns](../lib/compare-practices.ts) over shared timestamps. The switch appears above the headline only with multiple choices. Choosing a benchmark leaves the practice destination unchanged. Current prices must be less than five minutes old.
- [Trade journals](../lib/journal.ts) store optional intent, a private note, entry conditions and observed comparisons with each new fill. Older fills may lack these fields. Foreground checks require fresh prices for both sides in the five-minute window. [Recovery](../app/_hooks/use-history.ts) uses actual paired tracker observations in that window and writes missing marks only against the latest committed fills.
- [Mentor cards](../app/_components/mentor-card.tsx) show local warnings and insights automatically. Only expansion requests an optional explanation. Keep numeric facts, trade notes, token identifiers and wallet data out of the [mentor endpoint](../app/api/mentor/route.ts).
- The [mentor service](../lib/mentor-service.ts) reads server-only `AI_PROVIDER` and `AI_MODEL` settings. OpenAI GPT-6 Luna is the default. See [.env.example](../.env.example) for Groq and provider-specific keys.
- [Welcome](../app/_screens/welcome.tsx) appears only after checking IndexedDB and both legacy keys. Keep setup drafts and the illustrative chart local. The first setup transaction creates Main portfolio from a budget or supported wallet holdings. Concurrent submissions use the saved book.
- After setup, mirroring creates a separate practice portfolio. Changing or disconnecting the watched wallet removes comparison links and keeps all practice copies. [Wallet selection](../lib/wallet.ts) prioritizes copied mints within 12 non-core slots. [Dashboard calculations](../lib/dashboard.ts) separate raw balances from display rows and skip wallet samples during incomplete or failed refreshes.

## Development

Use Node.js 24 and npm. Run `npm ci`, then `npm run dev -- --port 3210`. Live data requires internet access. Optional server configuration is listed in [the environment example](../.env.example) and [README](../README.md#run-locally).

Run `npm run check`, `npm test` and `npm run build`. No lint script is configured.

See the [module map](architecture.md), [progress](PROGRESS.md) and [decisions](DECISIONS.md).

# Architectural decisions

ADR-001 through ADR-004 were reconstructed on 2026-12-13 from project discussions and `883834c`. Original decision dates are unknown. The [architecture guide](architecture.md) lists further proposals.

## Accepted in project discussions

### ADR-001 · Mobile-first practice and forward comparison

The owner prioritized a simple experience for newcomers and existing holders. Distinct modes separate virtual trades from watched funds. A configurable budget lets users start without a wallet. Mirroring gives both portfolios a common starting point.

The owner excluded historical replay because past market behavior may be misleading. The My wallet option in [Review](../app/_screens/review.tsx) uses paired observations from the mirror onward. The displayed gap includes wallet deposits and withdrawals, so it cannot isolate trading performance.

### ADR-002 · Split the frontend by responsibility

The owner requested smaller modules and short explanatory comments for maintainability. [The page](../app/page.tsx) coordinates screens and dialogs. Hooks own browser effects, while portfolio rules live in `lib/`. This allows [session tests](../tests/session.test.mjs) to run independently of React. Changes spanning the UI and state require tracing the shared hooks.

## Implemented in the foundation

These records describe the code. Formal approval and the original reasons for choosing specific technologies are unknown.

### ADR-003 · Browser-owned session and foreground plans

The original local storage implementation supported single-device practice without a server account. Clearing browser data loses the session. The foreground scheduler ran due buys while the app was visible. ADR-007 supersedes scheduling and ADR-010 supersedes storage.

### ADR-004 · Server-side data access and quote-only trading

[Next.js routes](../app/api) keep provider credentials server-side. [Practice quotes](../app/api/quote/route.ts) use a current swap route without requesting a wallet signature. A token can have a displayed price and still lack a route. Provider availability limits practice trading.

## Subsequent changes

### ADR-005 · Preserve wallet quantities independently of metadata

Implemented 2026-12-13. A metadata outage could look like a sale. The [wallet route](../app/api/wallet/route.ts) keeps quantities for selected mints and gives copied holdings priority within the existing lookup limit. This can exclude newly acquired tokens. Pausing the wallet comparison until required details return leaves gaps in history but avoids recording a false change.

### ADR-006 · Track average cost and compare against unchanged holdings

Implemented 2026-12-13. The [ledger](../lib/analysis.ts) updates both sides of each virtual fill at the same USDC dollar rate. Weighted average cost survives trade history trimming without retaining individual lots. Legacy sessions start from a dated snapshot because earlier entry prices are unavailable.

Review retains the actual balance difference from ADR-001. A second comparison reprices the opening quantities to isolate practice decisions from later wallet transfers. It requires current prices even for sold opening assets.

### ADR-007 · Focus on manual practice and individual decisions

Implemented 2026-12-13. The owner prioritized paper trading and comparisons. [Session restoration](../lib/session.ts) discards old schedules and retains completed fills. Automatic buys no longer run.

[Trade comparisons](../lib/trades.ts) keep each fill’s quantities fixed and value both sides at current prices. This answers whether keeping the original tokens would be worth more today, even after a subsequent sale. The comparison needs both prices and ignores subsequent activity. The ledger remains the source for portfolio P&L.

### ADR-008 · Local observations and optional AI explanations

Implemented 2026-12-14. The owner chose a friendly, honest mentor, optional intent and automatic warnings with details on demand. [Local rules](../lib/insights.ts) compute all amounts and choose the observation. Expanding it sends only predefined categories to the [mentor service](../lib/mentor-service.ts). This limits personalization but keeps private notes local and leaves the quote flow independent of AI availability.

The browser records paired prices near each checkpoint. Missing windows reduce the sample available for behavioural insights. No outcomes are inferred for those windows.

The owner chose GPT-6 Luna as the default and requested configurable providers and models. Server settings allow switching without code changes. Each provider uses its own key and request format. If the selected provider fails, the app uses local copy so no other provider receives the request.

### ADR-009 · Optional practice portfolios and a shared comparison window

Implemented 2026-12-14. The owner requested a single default portfolio with optional independent experiments. The [Home switcher](../app/_dialogs/portfolios.tsx) keeps the last practice destination separate from the wallet view. A wallet copy creates a new portfolio so the previous history survives. Storage and price coverage now scale with the number of portfolios.

[Practice comparisons](../lib/compare-practices.ts) use percentage returns from the earliest retained observation priced for both portfolios. This accounts for different starting amounts and dates. Earlier performance is excluded, and the shared window can shorten when old observations expire.

### ADR-010 · Serialize portfolio changes across tabs

Implemented 2026-12-14. Saving entire in-memory snapshots could overwrite another tab’s trades. An [IndexedDB transaction](../lib/book-store.ts) reads the latest collection, applies a synchronous change and commits the result before acknowledging it. Notifications trigger reads only. This keeps practice local and requires browser storage. A single record simplifies atomic updates across portfolios at the cost of rewriting the collection on each change.

### ADR-011 · Collect shared prices and reconstruct practice charts locally

Implemented 2026-12-14. The owner chose Cloudflare Workers and D1 for frequent collection at low cost. Batching mints across portfolios limits provider calls and avoids storing user balances. The browser can reconstruct past values only where both observed prices and retained fills support them. This adds a separate deployment and cannot recover earlier unobserved prices or wallet transfers.

### ADR-012 · Count provider calls across frontend instances

Implemented 2026-12-14. Local counters reset on cold starts and cannot coordinate separate instances. Optional shared Redis counters enforce minute and day budgets after caching and before each provider request. Only provider names and time windows enter Redis. A configured store outage blocks uncached calls to protect paid access. The existing tracker and D1 schema stay independent.

### ADR-013 · Separate historical chart prices from observed trade outcomes

Implemented 2026-12-15. CoinGecko Onchain returned null for USDC while its standard feed had a fresh quote. The [Worker](../tracker/worker.ts) retries missing core coins together, costing at most one extra call per run. Extending ADR-011, historical samples less than five minutes old can fill missing prices in existing chart slots. A separate table and explicit chart request keep these estimates out of trade checkpoints. Missing slots and unavailable tokens still leave gaps.

### ADR-014 · Audit the full registry and limit recovery requests

Implemented 2026-12-15. Starting from snapshots alone misses tokens that never received prices. The [hourly audit](../tracker/recovery.ts) checks a rolling day, so a delayed run can retry recent gaps. Request caps and a cooldown limit provider usage but can leave gaps under heavy load. Missing non-core prices can use a [Jupiter quote](../tracker/alternate.ts) with a verified Solana block time for charts only. Wallet comparisons still require paired wallet observations.

### ADR-015 · Estimate XO Cash only in historical charts

Implemented 2026-12-15. Missing XO prices blocked entire practice valuations. The owner chose a $1 fallback for that mint alone when an existing snapshot lacks a price. Chart inspection uses the same presentation for all points, so deviations from $1 can be hidden. Estimates cannot set a portfolio comparison baseline, determine a drawdown or change P&L.

### ADR-016 · Reconcile wallet gaps locally for Review

Implemented 2026-12-15. Extending ADR-011, the browser works backwards from a complete wallet read. For gaps predating snapshot storage, the original copy ledger preserves opening quantities even after practice trades. These provide an independent check on every reconstructed mint. It checks [Helius balance changes](../lib/helius.ts) even when the endpoints match, because intervening transfers can cancel out. The shared book retains verified changes for reuse across copies. Only Review computes the estimated values. Restricting price queries to practice history and a fixed core set keeps wallet activity out of Cloudflare and can leave newly acquired assets unpriced.

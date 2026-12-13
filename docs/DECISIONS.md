# Architectural decisions

ADR-001 through ADR-004 were reconstructed on 2026-12-13 from project discussions and `883834c`. Original decision dates are unknown. The [architecture guide](architecture.md) lists further proposals.

## Accepted in project discussions

### ADR-001 · Mobile-first practice and forward comparison

The owner prioritized a simple experience for newcomers and existing holders. Distinct modes separate virtual trades from watched funds. A configurable budget lets users start without a wallet. Mirroring gives both portfolios a common starting point.

The owner excluded historical replay because past market behavior may be misleading. [Compare](../app/_screens/compare.tsx) uses paired observations from the mirror onward. The displayed gap includes wallet deposits and withdrawals, so it cannot isolate trading performance.

### ADR-002 · Split the frontend by responsibility

The owner requested smaller modules and short explanatory comments for maintainability. [The page](../app/page.tsx) coordinates screens and dialogs. Hooks own browser effects, while portfolio rules live in `lib/`. This allows [session tests](../tests/session.test.mjs) to run independently of React. Changes spanning the UI and state require tracing the shared hooks.

## Implemented in the foundation

These records describe the code. Formal approval and the original reasons for choosing specific technologies are unknown.

### ADR-003 · Browser-owned session and foreground plans

[Local storage](../app/_hooks/use-session.ts) supports single-device practice without a server account. Clearing browser data loses the session. The [plan runner](../app/_hooks/use-plan-runner.ts) checks due buys while visible and on return. A successful fill skips missed intervals. Failed attempts remain due. Closed tabs cannot execute plans.

### ADR-004 · Server-side data access and quote-only trading

[Next.js routes](../app/api) keep provider credentials server-side. [Practice quotes](../app/api/quote/route.ts) use a current swap route without requesting a wallet signature. A token can have a displayed price and still lack a route. Provider availability limits practice trading.

## Subsequent changes

### ADR-005 · Preserve wallet quantities independently of metadata

Implemented 2026-12-13. A metadata outage could look like a sale. The [wallet route](../app/api/wallet/route.ts) keeps quantities for selected mints and gives copied holdings priority within the existing lookup limit. This can exclude newly acquired tokens. Pausing comparison until required details return leaves gaps in history but avoids recording a false change.

### ADR-006 · Track average cost and compare against unchanged holdings

Implemented 2026-12-13. The [ledger](../lib/analysis.ts) updates both sides of each virtual fill at the same USDC dollar rate. Weighted average cost survives trade history trimming without retaining individual lots. Legacy sessions start from a dated snapshot because earlier entry prices are unavailable.

Compare retains the actual balance difference from ADR-001. A second comparison reprices the opening quantities to isolate practice decisions from later wallet transfers. It requires current prices even for sold opening assets.

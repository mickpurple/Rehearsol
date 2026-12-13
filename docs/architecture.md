# RehearSOL architecture

Start with [the page](../app/page.tsx). It selects a screen, keeps navigation visible, and opens one dialog at a time. The browser owns the practice session. Next.js route handlers talk to market providers and Solana RPC.

## Where to make a change

| Task | Start here |
| --- | --- |
| Change the Home balance or portfolio chart | [Home](../app/_screens/home.tsx) and [Chart](../app/_components/chart.tsx) |
| Change the header, mode switch or tabs | [Screen](../app/_components/screen.tsx) and [navigation](../app/_hooks/use-navigation.ts) |
| Change token search or picker results | [Discovery](../app/_components/token-list.tsx) and [search requests](../app/_hooks/use-discovery.ts) |
| Edit a token’s details or comparison | [Token detail](../app/_screens/token-detail.tsx) and [Compare](../app/_screens/compare.tsx) |
| Add or change a dialog | [Dialog selection](../app/_dialogs/dialogs.tsx), [settings](../app/_dialogs/settings.tsx), [wallet](../app/_dialogs/wallet.tsx) and [trade review](../app/_dialogs/deal.tsx) |
| Change recurring buys | [Plans](../app/_screens/plans.tsx) and [the plan runner](../app/_hooks/use-plan-runner.ts) |
| Change storage or refresh behavior | [Session storage](../app/_hooks/use-session.ts), [market polling](../app/_hooks/use-market.ts) and [wallet polling](../app/_hooks/use-wallet-refresh.ts) |
| Change the math or session rules | [Portfolio math](../lib/portfolio.ts), [session changes](../lib/session.ts) and [dashboard calculations](../lib/dashboard.ts) |
| Adjust shared controls or styling | [UI components](../app/_components/ui.tsx), [formatting](../lib/format.ts) and [CSS](../app/style.css) |
| Change a provider or endpoint | [API routes](../app/api), [market data](../lib/market.ts) and [provider helpers](../lib/providers.ts) |

## How a trade reaches the chart

1. [The portfolio hook](../app/_hooks/use-portfolio.ts) restores the saved session and requests prices for holdings, plans, the watched wallet and visible tokens. The first current USDC price converts a new budget once.
2. A manual trade shows the quote for review. A due plan requests its own quote while the app is visible. Both call `settle` using the latest session. A paused or removed plan cannot spend a pending quote.
3. The session hook saves the result under `rehearsol.v1`. Dialog drafts, price responses and navigation stay temporary. Mirroring creates a separate practice balance and resets practice history and plans.
4. `observe` records portfolio values when required prices are available. Compare uses paired observations. Deposits and withdrawals affect the difference.

## What I’d improve next

### 1. Keep comparison accurate during provider failures

The [wallet route](../app/api/wallet/route.ts) checks metadata for up to 12 additional mints. A previously copied asset can disappear from the response if its metadata lookup fails or it falls outside that group. Compare can then show a difference even if the user still holds it.

Keep raw quantities separate from metadata. Prioritize previously copied mints on refresh and flag incomplete snapshots. Test a wallet with 13 extra mints, then drop metadata for a copied one. Compare should show that data is incomplete until the holding can be verified.

### 2. Make the wallet and charts easier to read

- Try **Watch only** in place of **Real money**. The current label suggests trading is possible. Keep the public address and last successful refresh time visible.
- Label both lines on Compare and distinguish them with different markers. Today the dots are spaced by observation count, so a day offline can look like a minute. Show the time range and mark long gaps.
- Preserve Explore’s scroll position after opening a token. Give public token details a URL so browser Back works. Keep wallet addresses and trade drafts out of URLs.

### 3. Make retries predictable

The [browser request helper](../lib/request.ts) times out after 18 seconds. Several sequential provider attempts can each take 8.5 seconds. Give each route a total time budget, return usable partial data where appropriate, and retry only the failed resource. Add request quotas before making paid provider access public.

### 4. Keep local practice simple

The current browser model fits single-device practice. Validate saved session data before rendering and add a migration when the storage format changes. Two tabs can still write competing updates. Coordinate plan execution across tabs before supporting concurrent use. A server-side scheduler becomes useful if plans need to run while the app is closed.

## Checks

Run `npm test` for portfolio and session rules, `npm run check` for types and `npm run build` for the production build. For UI changes, walk through the [practice flow](../README.md#try-the-flow). Also dismiss a slow wallet request and refresh prices while two plans are due. A dismissed wallet should stay disconnected, and each due plan should be attempted at most once in that batch.

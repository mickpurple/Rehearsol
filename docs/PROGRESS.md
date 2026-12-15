# Project progress

Updated 2026-12-15 · `main` · UI baseline `9fbeb33`

## Implemented

- [Rehearsol branding](../design/brand/README.md) includes the shared spark, app icons, manifest and social card. The [layout](../app/layout.tsx) resolves share URLs at build time. Check the public preview after deployment.
- [Welcome](../app/_screens/welcome.tsx) offers a virtual budget or read-only wallet copy, then a dismissible Explore prompt. [Onboarding tests](../tests/onboarding.browser.cjs) cover both paths, refresh, migration, failed saves, competing tabs and the first fill through Review.
- [Navigation](../app/responsive.css) moves to the header at 768 px. From 960 px, Home, token details and populated Review screens pair the overview with a second column. Explore and Trades keep a single list. Plans and automatic buys are removed. Existing sessions keep completed trades and drop saved schedules on load.
- [Multiple portfolios](../lib/portfolios.ts) support v1 migration, creation, renaming, reset, deletion and independent wallet copies. Home uses a custom switcher. Explore keeps the last practice destination. A second portfolio enables portfolio pickers.
- [Cross-tab saves](../lib/book-store.ts) migrate v1 and v2 local storage, serialize changes and keep selections independent. Stale reset and delete confirmations cannot erase newer trades.
- [Portfolio comparisons](../app/_screens/review-result.tsx) show the return gap in percentage points over shared timestamps. Tap either row for [holdings](../app/_dialogs/review-holdings.tsx).
- Home shows [practice P&L](../app/_components/performance.tsx), allocation and the latest trade. Review shows the dollar gap against holding or a linked wallet and the [three latest decisions](../app/_screens/decisions.tsx). See all opens Trades.
- [Individual trade tracking](../app/_dialogs/trade-details.tsx) is available from confirmation, history and token pages. The Trades view includes closed positions and paginates the latest 150 fills.
- [Practice mentor](../lib/insights.ts) adds optional intent and notes, pre-trade warnings, entry snapshots, 1h/24h/7d comparisons and recurring patterns by side and optional intent. [Checkpoint recovery](../lib/history.ts) uses paired observations even after a sale. On-demand explanations support OpenAI and Groq with a local fallback.
- Explore includes new pools, sorting, recent tokens and a persistent watchlist shared with the picker. Token details and trade review flag market risks. [Token charts](../lib/token-chart.ts) default to 1H. The chart and percentage change follow the selected fixed range (1H, 24H, 7D, 30D or 90D).
- [Portfolio charts](../lib/timeline.ts) default to 1H. Fixed 1H, 24H, 7D and 30D windows update headline changes. All fits available history. Charts support touch and keyboard inspection and practice gap filling with [Cloudflare price history](../tracker/README.md). [Phone and desktop Review tests](../tests/review.browser.cjs) verify independent practice and benchmark lines across all five ranges. The in-app Back button restores the previous list position after viewing a token.
- [Wallet checks](../tests/wallet.test.mjs) cover copied mint priority, incomplete data, recovery and confirmed removals. Failed refreshes block copying stale balances.
- [My wallet recovery](../lib/wallet-history.ts) uses optional Helius history and existing tracker prices. [Chrome fixtures](../tests/wallet-history.browser.cjs) cover pre-upgrade mirrors, independent lines, shared claims, cache reuse, throttling and disconnects. Local Review displayed continuous practice and wallet lines after live Helius recovery.
- The frontend split is in the foundation commit. [app/page.tsx](../app/page.tsx) coordinates the extracted screens, dialogs, components and hooks. The [architecture guide](architecture.md) maps them.
- [README](../README.md) includes local setup, a demo walkthrough, provider attribution and screenshots. The Cloudflare Worker and D1 are live. Local Next.js is connected. The frontend was not deployed as part of this work.

## In progress

No active implementation owner is recorded.

## Suggested next steps

1. **Verify the next frontend deployment** includes XO chart estimates and refresh on tab return. The [registry audit](../tracker/README.md#recover-chart-prices) still reports missing source prices because the XO fallback runs in the browser.
2. **Evaluate mentor quality** with first-time users and verify Groq live when a key is available.
3. **Expand live wallet testing.** The owner confirmed basic mirroring. Check more than 12 non-core mints across refreshes with several wallet copies.
4. **Check first-time use.** Verify that newcomers can find optional intent and that returning users discover the portfolio benchmark selector.
5. **Before public use**, configure [shared quota settings](../README.md#deploy-the-frontend) and check provider budgets. Extend validation of nested saved data.

## Hackathon handoff

The original brief targets 15 December 2026 at 9 PM IST. Verify the live app, public GitHub repository and demo video of up to three minutes before submission. Their public links and submission status are unknown.

## Verification

[Responsive checks](../tests/onboarding.browser.cjs) verify desktop setup, sticky navigation, column placement and trade drafts across resizes. [Mobile fixtures](../tests/mobile.browser.cjs) cover 320, 390 and 430 px, 12 non-core holdings, Phantom, unavailable prices, search and quote retries, history and portfolio selection. The local production build returned 15 paired SOL and USDC history rows from the live tracker in one hour. Redis script checks used local Redis and simulated REST responses. Hosted Redis and the public frontend remain unverified.

On 2026-12-15 the hourly recovery job and registry audit deployed. After 90 USDC repairs, only XO still had missing prices. A local Chrome check of a four-token practice portfolio using 20 hours of tracker history showed continuous coverage with the XO fallback. Type checks, 118 unit tests, the build and both Chrome recovery checks passed.

On 2026-12-14, type checks, 108 unit tests, formatting and the production build passed. [Mobile Review tests](../tests/review.browser.cjs) covered all four wallet and portfolio combinations at widths from 320 to 430 px. [Chrome fixtures](../tests/recovery.browser.cjs) covered delayed recovery across tabs, mobile inspection, paired comparisons and mentor privacy. Local Worker and D1 checks covered collection, a simulated 16-minute gap, reload, comparison and tracker failure in Chrome. A separate live collector check returned SOL and USDC prices. [Two-tab Chrome checks](../tests/tabs.browser.cjs) covered concurrent buys, conflicting spends, reloads and stale resets. With sync notifications blocked, four tabs retained all 20 simulated fills after reload. Additional checks covered simultaneous migration, independent edits, stale deletion, delayed wallet reads and quota failures.

[Mentor tests](../tests/mentor.test.mjs) cover all seven intents, checkpoint reversals and AI wording checks. Live synthetic checks covered concentration, sale, timing, pattern and wallet explanations. Groq used mocks. Mobile fixtures verified the local fallback on provider failure and category-only requests.

Chrome checks at 320, 390, 430 and 1180 px used simulated data. Coverage includes migration, creation, switching, wallet copies, trading, comparison, privacy, quote invalidation, rename, reset and deletion back to one portfolio. Earlier checks covered intent, warnings, offline responses and 24h observations.

Previous live checks covered SOL quotes, virtual buys and partial sales, P&L, comparison, new pools and watchlists. Wallet transfers were simulated.

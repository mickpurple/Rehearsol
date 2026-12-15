# Rehearsol architecture

Start with [the page](../app/page.tsx). It selects a screen, keeps navigation visible, and opens one dialog at a time. The browser owns the practice session. Next.js route handlers talk to market providers, Solana RPC and the optional mentor provider.

## Where to make a change

| Task | Start here |
| --- | --- |
| Change the Home balance or portfolio chart | [Home](../app/_screens/home.tsx) and [Chart](../app/_components/chart.tsx) |
| Change the header, mode switch or tabs | [Screen](../app/_components/screen.tsx) and [navigation](../app/_hooks/use-navigation.ts) |
| Manage practice portfolios | [Portfolio state](../lib/portfolios.ts), [switcher](../app/_dialogs/portfolios.tsx) and [editing](../app/_dialogs/edit-portfolio.tsx) |
| Compare practice portfolios | [Paired observations and returns](../lib/compare-practices.ts) and [comparison UI](../app/_screens/review-result.tsx) |
| Change token search or picker results | [Discovery](../app/_components/token-list.tsx) and [search requests](../app/_hooks/use-discovery.ts) |
| Change watchlists, sorting or risk thresholds | [Discovery rules](../lib/discovery.ts) and [pool discovery](../app/api/discover/route.ts) |
| Change P&L or the holding comparison | [Ledger and calculations](../lib/analysis.ts) and [performance views](../app/_components/performance.tsx) |
| Edit a token’s details or comparison | [Token detail](../app/_screens/token-detail.tsx) and [Review](../app/_screens/review.tsx) |
| Add or change a dialog | [Dialog selection](../app/_dialogs/dialogs.tsx), [settings](../app/_dialogs/settings.tsx), [wallet](../app/_dialogs/wallet.tsx) and [trade review](../app/_dialogs/deal.tsx) |
| Track an individual trade | [Trade calculations](../lib/trades.ts), [rows](../app/_components/trade-list.tsx) and [trade details](../app/_dialogs/trade-details.tsx) |
| Change the journal or mentor | [Entry data and checkpoints](../lib/journal.ts), [insights](../lib/insights.ts), [trade intent](../app/_dialogs/trade-intent.tsx) and [mentor cards](../app/_components/mentor-card.tsx) |
| Change AI explanations | [Local copy and input checks](../lib/mentor.ts), [server route](../app/api/mentor/route.ts) and [model call](../lib/mentor-service.ts) |
| Change storage or refresh behavior | [Transactions](../lib/book-store.ts), [session hook](../app/_hooks/use-session.ts), [market polling](../app/_hooks/use-market.ts) and [wallet polling](../app/_hooks/use-wallet-refresh.ts) |
| Change the math or session rules | [Portfolio math](../lib/portfolio.ts), [session changes](../lib/session.ts) and [dashboard calculations](../lib/dashboard.ts) |
| Adjust shared controls or styling | [UI components](../app/_components/ui.tsx), [formatting](../lib/format.ts) and [CSS](../app/style.css) |
| Adjust a specific view | [Token rows and charts](../app/_components/markets.css), [screens](../app/_screens/screens.css) and [dialogs](../app/_dialogs/sheets.css) |
| Change a provider or endpoint | [API routes](../app/api), [market data](../lib/market.ts) and [provider helpers](../lib/providers.ts) |

## How a trade reaches the chart

1. [The portfolio hook](../app/_hooks/use-portfolio.ts) requests prices across portfolios, prioritizing the selected token and holdings within the 96 non-core mint limit. The first current USDC price converts a new budget once.
2. Confirming a quote calls `fillPractice` inside an IndexedDB read/write transaction. It finds the reviewed portfolio by ID, checks its creation time and calls `settle` against the latest holdings and ledger.
3. On commit, [the session hook](../app/_hooks/use-session.ts) updates the tab and notifies its peers via BroadcastChannel or a storage event. Tabs reread on notification, focus and page restoration. Reset and delete check the original portfolio and fill count, which survives journal trimming.
4. `observeBook` updates all journals and samples fully priced portfolios together, including unchanged peers. Optional `held` and `wallet` values require complete data. Portfolio returns use exact shared timestamps. Local samples remain authoritative.
5. When configured, the [market handler](../app/api/market/route.ts) registers priced practice and opening mints after responding. The [Worker](../tracker/worker.ts) collects CoinGecko prices independently. For gaps, [useHistory](../app/_hooks/use-history.ts) requests paged observations through [Next.js](../app/api/history/route.ts). The [browser](../lib/history.ts) walks fills backwards from current holdings and adds only fully priced points to the displayed book.

The [chart component](../app/_components/chart.tsx) draws the same lilac line and fading gradient on Home and Explore token details. Watch Only uses mint. Review uses the same gradient under Practice, draws the dashed benchmark above both the fill and solid line, then adds the markers. The [timeline](../lib/timeline.ts) positions observations by elapsed time, breaking after five minutes without data and allowing for hourly and daily archives. Each line breaks independently. The chart smooths each segment with cubic Bézier curves that pass through every reading and stay within adjacent values. Inspection marks either missing value unavailable. Home and Review share fixed windows (1H by default, 24H, 7D or 30D). All fits the available history. Fixed windows use the first measured reading in the period for Home changes and the first shared reading for Review. Dollar comparisons subtract the benchmark’s change from the practice change. All retains the original balance comparison. Watch only uses recorded wallet values.

Visible market rows on Home and Explore fetch 24-hour prices through the [chart route](../app/api/chart/route.ts). Missing history leaves that area blank. Searches and the token picker skip the extra chart requests. Token detail requests [timestamped prices](../lib/token-chart.ts) on demand. The browser caches up to 32 mint and range combinations, including pending requests. Token detail defaults to a fixed 1H window and compares the current price to the first sample in the selected window. The server shares the 24H coin feed across previews, 1H and 24H. Pool charts use five-minute candles for 1H and hourly candles for 24H. Longer ranges use hourly samples for 7D and 30D and daily samples for 90D.

## How mentoring works

- A trade stores its entry marks, market metrics, before/after allocation and optional intent. Sales also store the realized change when a ledger exists. `marketMints` includes sold assets during checkpoint windows. Independent of chart gaps, `useCheckpointRecovery` queries rounded windows for missing marks across all portfolios. A background transaction uses the first complete observation in each window and preserves existing marks.
- [Trade insights](../lib/insights.ts) compare the earliest and latest recorded checks for a change from ahead to behind or vice versa. Ties and missing checks cannot establish a reversal. The current comparison is separate.
- Outcome patterns require at least five observed trades on the same side at one horizon and at least 70% ahead or behind. Intent groups take priority. Early reversals require both checkpoints on the same trades.
- Expanding a card posts only a topic, optional trade side, reason category and relative outcome. The server derives the stage and a [built-in reflection](../lib/mentor.ts) from those categories. Pending orders, completed trades, patterns and portfolios have different prompts. Server settings select [OpenAI Responses](https://developers.openai.com/api/docs/guides/structured-outputs) with `store: false` or [Groq Chat Completions](https://console.groq.com/docs/structured-outputs). Both use the same strict schema and local checks for topic and wording. Refusals, errors and timeouts leave the built-in explanation available.
- Each process caches up to 128 results keyed by provider, model and categorical input for one hour, backs off for 30 seconds on failure and limits new model calls to 20 per minute. The shared quota also caps new explanations at 200 per UTC day.

## How wallet refreshes affect Review

The [wallet route](../app/api/wallet/route.ts) accepts an optional `priority` list of copied mints. [Wallet selection](../lib/wallet.ts) intersects it with current positive balances before filling the 12 non-core slots. Active copies get priority. A copied mint outside the priority limit that may have been omitted pauses its wallet comparison. Raw quantities survive metadata failures. The route counts mints beyond the cap, and the dashboard adds unsupported rows to the omitted count.

[Wallet polling](../app/_hooks/use-wallet-refresh.ts) rechecks legacy snapshots without `metadataFailed`. The dashboard pauses mirroring and wallet observations while refreshing, after a failed read or when a copied balance lacks required data. See [wallet tests](../tests/wallet.test.mjs).

[Wallet history](../lib/wallet-history.ts) retains up to 24 pairs of complete wallet reads spaced over five minutes apart. Review claims eligible gaps in one IndexedDB transaction with a five-minute retry delay. The [server](../app/api/wallet/history/route.ts) reads up to three [Helius pages](../lib/helius.ts) newest first with `tokenAccounts=balanceChanged`. It follows signature cursors until exhaustion or coverage of the oldest requested boundary. Missing timestamps, invalid pagination and truncated results fail closed.

The browser undoes balance changes newest first and checks each mint against the opening read. For older gaps, Review uses the original linked copy’s opening quantities and the earliest retained complete read, or a fresh read if none was saved. It rejects negative balances and activity within 25 seconds of a wallet read. Payer fees are counted once, checking reported net SOL before trying a separate debit. A committed claim and address must still match before caching verified deltas. Review skips chart slots within five seconds of a change and prices the rest independently of practice using the same tracker timestamps and XO rule. During refresh, unchanged practice values alone do not trigger a sample. Review collapses redundant practice-only ticks followed by matching priced observations within 18 seconds. A recorded If held mark can fill a missing wallet reading only when verified quantities match the entire original basket at that instant. Stored observations and Watch only remain unchanged.

## Provider requests

[Server requests](../lib/providers.ts) share up to 300 cached public responses and pending requests per instance. Failure releases the entry. Quotes, RPC reads, wallet snapshots and history responses bypass shared caches. API responses use no-store. JSON limits apply even without a content length.

[Quotas](../lib/quota.ts) count upstream attempts after cache lookup, with fixed UTC minute and day windows plus a second window for Helius. The local guard limits requests to Redis too. With [shared settings](../README.md#deploy-the-frontend), Redis atomically reserves all applicable windows across instances using service names and time buckets. These are global budgets, so one client could exhaust a window. The separate scheduled Worker has its own costs.

The browser timeout is 18 seconds. Chart fallbacks have at most five 2.8-second attempts. Wallet RPC calls run in parallel within six seconds, followed by at most three 2.8-second metadata attempts. Missing market batches run concurrently. Quotes have seven seconds and expire after 20 seconds. Provider throttling can pause further calls in the same instance.

## What I’d improve next

### 1. Make the wallet and charts easier to read

- Check whether newcomers can find Watch only from the balance menu and understand that a wallet copy gets its own practice history.
- Give public token details a URL so browser Back works. Keep wallet addresses and trade drafts out of URLs.

### 2. Keep local practice simple

IndexedDB stores the v2 collection under `rehearsol / books / rehearsol.v2`. First open imports v2 or legacy v1 local storage and removes the matching source only after commit. Extend the v2 structure checks to nested ledgers and trades.

## Checks

Run `npm test`, `npm run check` and `npm run build`. Walk through the [practice flow](../README.md#try-the-flow). Check that a dismissed wallet request stays disconnected and that a missing price hides the affected comparison. See [trade tests](../tests/trades.test.mjs) for buys, sales, repricing and deposits.

For the optional [multi-tab regression](../tests/tabs.browser.cjs), run `node tests/tabs.browser.cjs 3210` against the local app with Chrome and `playwright-core` available on Node’s module path. Run `node tests/review.browser.cjs 3210` for benchmark selection, holdings and history navigation. Run `node tests/wallet-history.browser.cjs 3210` for wallet recovery, stale responses and throttling across tabs. Run `node tests/recovery.browser.cjs 3210` for delayed checkpoint recovery, chart controls and mentor privacy. Run `node tests/token-chart.browser.cjs 3210` for Explore range switching, caching and retries. Run `node tests/onboarding.browser.cjs 3210` for initial setup and `node tests/mobile.browser.cjs 3210` for the full mobile journey. These tests use isolated browser contexts and simulated API responses.

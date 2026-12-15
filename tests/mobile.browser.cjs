// Run against the local production build. All providers and Phantom are fixtures.
const test = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const url = 'http://127.0.0.1:' + Number(process.argv[2] || 3210)
const button = (page, name) => page.getByRole('button', { name, exact: true })
const tap = (page, name) => button(page, name).tap()
test('Mobile recovery, long-tail wallet, trading and history', async (t) => {
  const { SOL, USD, known } = await import('../lib/tokens.ts')
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  for (const width of [320, 390, 430]) {
    const p = await browser.newPage({
      viewport: { width, height: width === 320 ? 668 : 844 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
    })
    p.setDefaultTimeout(6500)
    const errors = []
    p.on('pageerror', (err) => errors.push(err.message))
    const dialog = p.locator('dialog[open]')
    async function capture(name) {
      const overflow = await p.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll('dialog[open]')].some(
          (el) => el.scrollWidth > el.clientWidth,
        ),
      )
      assert(!overflow, name + ' overflows at ' + width)
      if (process.env.MOBILE_SCREENSHOTS)
        await p.screenshot({
          path: process.env.MOBILE_SCREENSHOTS + '/' + width + '-' + name + '.png',
          animations: 'disabled',
        })
    }
    const tokens = Array.from({ length: 12 }, (_, i) => ({
      mint: '1'.repeat(31) + 'ABCDEFGHJKLM'[i],
      name: i ? 'Practice token ' + i : 'LongTailTokenWithAnExtremelyLongName',
      symbol: i ? 'T' + i : 'VERY_LONG_NAME',
      decimals: 6,
    }))
    const holdings = Object.fromEntries(tokens.map((token) => [token.mint, 20]))
    let searched = false,
      quoted = false,
      missing = true
    await p.addInitScript((key) => {
      window.phantom = { solana: { connect: async () => ({ publicKey: key }) } }
    }, SOL)
    await p.route('**/api/**', async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname,
        time = Date.now()
      if (path === '/api/market') {
        const prices = Object.fromEntries(
          tokens.map((token) => [token.mint, { usd: 1, time, source: 'Fixture' }]),
        )
        prices[USD] = { usd: 1, time }
        prices[SOL] = {
          usd: 100,
          time: missing ? time - 310000 : time,
          change: 3,
          source: 'Fixture',
        }
        return route.fulfill({ json: prices })
      }
      if (path === '/api/wallet')
        return route.fulfill({
          json: {
            address: SOL,
            holdings: { ...holdings, [USD]: 1000 },
            tokens,
            omitted: 2,
            metadataFailed: false,
          },
        })
      if (path === '/api/discover') {
        if (!searched) {
          searched = true
          return route.fulfill({ status: 429, json: { error: 'Search is busy.' } })
        }
        return route.fulfill({ json: [known[SOL]] })
      }
      if (path === '/api/chart')
        return route.fulfill({
          json: req.url().includes('range=')
            ? {
                points: [
                  [time - 300000, 99],
                  [time, 100],
                ],
                step: 300000,
              }
            : [99, 100],
        })
      if (path === '/api/quote') {
        if (!quoted) {
          quoted = true
          return route.fulfill({ status: 503, json: { error: 'Quote unavailable.' } })
        }
        return route.fulfill({
          json: { time, input: USD, output: SOL, amount: 25, received: 0.25 },
        })
      }
      return route.fulfill({ json: [] })
    })
    await p.goto(url)
    if (width !== 390) {
      await tap(p, 'Mirror my wallet')
      await tap(p, 'Connect Phantom')
      await button(p, 'Copy to practice').waitFor()
      await capture('wallet')
      await tap(p, 'Copy to practice')
    } else {
      await tap(p, 'Start with virtual money')
      await tap(p, 'Start practicing')
    }
    await button(p, 'Explore tokens').waitFor()
    await capture('home')
    await tap(p, 'Explore tokens')
    await tap(p, 'Watchlist')
    await p.getByText('Your watchlist').waitFor()
    await capture('empty')
    await tap(p, 'Trending')
    await p.locator('.searchSkeleton').waitFor()
    await capture('loading')
    await button(p, 'Retry search').waitFor()
    await capture('search-error')
    await tap(p, 'Retry search')
    const sol = p.getByRole('button', { name: /Solana SOL/ }).first()
    await sol.waitFor()
    await capture('explore')
    await sol.tap()
    await p.getByRole('slider').waitFor()
    await capture('token')
    await tap(p, 'Practice buy')
    await button(p, 'Current price unavailable. Retry prices').waitFor()
    assert(await button(p, 'Review quote').isDisabled())
    await capture('stale')
    missing = false
    await tap(p, 'Current price unavailable. Retry prices')
    await tap(p, 'Review quote')
    await button(p, 'Retry quote').waitFor()
    await capture('quote-error')
    await tap(p, 'Retry quote')
    await button(p, 'Confirm practice buy').waitFor()
    await capture('quote')
    await tap(p, 'Confirm practice buy')
    await button(p, 'View trade').waitFor()
    await capture('confirmation')
    await tap(p.locator('.toast'), 'Review')
    await button(p, 'See all').waitFor()
    await capture('review')
    await tap(p, 'See all')
    await p.getByRole('heading', { name: 'Trades' }).waitFor()
    await capture('history')
    await p.locator('button.row').filter({ hasText: 'Bought SOL' }).first().tap()
    await capture('details')
    await tap(p, 'Close')
    await tap(p, 'Back to Review')
    await tap(p, 'Home')
    await tap(p, 'Practice balance')
    await tap(p, 'Create portfolio')
    await tap(p, 'Create portfolio')
    await button(p, 'Practice 2').waitFor()
    await tap(p, 'Practice 2')
    await capture('portfolios')
    await dialog.getByRole('button', { name: /Main portfolio/ }).tap()
    await button(p, 'Main portfolio').waitFor()
    assert.deepEqual(errors, [])
    await p.close()
  }
})

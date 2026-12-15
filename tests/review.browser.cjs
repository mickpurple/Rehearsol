// Same local Chrome setup as tabs.browser.cjs. All balances and prices are fixtures.
const assert = require('node:assert/strict')
const test = require('node:test')
const { chromium } = require('playwright-core')
const url = 'http://127.0.0.1:' + Number(process.argv[2] || 3210)

test('Review adapts to available benchmarks and keeps comparisons separate from trading', async (t) => {
  const { SOL, USD, core, known } = await import('../lib/tokens.ts')
  const { newBook } = await import('../lib/portfolios.ts')
  const { mirrorWallet, settle, fresh } = await import('../lib/session.ts')
  const { observe } = await import('../lib/dashboard.ts')
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const jup = core[1].mint
  const now = Date.now()
  const start = now - 3600000
  const marks = {
    [USD]: { usd: 1, time: now },
    [SOL]: { usd: 125, time: now },
    [jup]: { usd: 1, time: now },
  }
  const early = {
    ...marks,
    [SOL]: { usd: 104, time: start },
    [USD]: { usd: 1, time: start },
    [jup]: { usd: 1, time: start },
  }
  const wallet = {
    address: 'fixture',
    holdings: { [USD]: 999, [SOL]: 1 },
    tokens: [],
    time: now,
    metadataFailed: false,
    omitted: 0,
  }
  const copy = mirrorWallet(
    fresh(),
    { ...wallet, holdings: { [USD]: 1020, [SOL]: 1, [jup]: 50 } },
    1174,
    early,
  )
  copy.since = copy.ledger.since = start
  const sale = settle(
    copy,
    known[jup],
    { input: jup, output: USD, amount: 50, received: 43.6, time: start },
    early,
    start,
  )
  const practice = settle(
    sale,
    known[SOL],
    { input: USD, output: SOL, amount: 207.5, received: 2, time: start + 1 },
    early,
    start + 1,
  )
  const size = 36
  const ticks = Array.from({ length: size }, (_, i) => ({
    time: start + i * 100000,
    practice: 1174 + i * 1.9 + Math.sin(i) * 6,
    held: 1174 + i * 0.6,
    wallet: 1174 - i * 1.4,
  }))
  for (const [linked, multiple, width] of [
    [true, true, 390],
    [true, false, 430],
    [false, true, 320],
    [false, false, 390],
    [true, true, 1280],
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: true })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(5000)
    await page.route('**/api/**', (route) =>
      route.fulfill({ json: route.request().url().includes('/api/market') ? marks : [] }),
    )
    const book = newBook({
      ...practice,
      ticks: ticks.map((tick, i) =>
        i >= 10 && i < 26 ? { ...tick, [linked ? 'wallet' : 'held']: undefined } : tick,
      ),
      wallet: linked ? wallet : undefined,
      mirror: linked ? wallet.address : undefined,
    })
    if (multiple)
      book.portfolios.push({
        ...observe(fresh(500), marks, now),
        id: 'peer',
        name: 'Long-tail ideas',
        ticks: ticks.map((p) => ({ time: p.time, practice: 490 })),
      })
    await page.addInitScript(
      (book) => localStorage.setItem('rehearsol.v2', JSON.stringify(book)),
      book,
    )
    await page.goto(url)
    const button = (name) => page.getByRole('button', { name, exact: true })
    if (linked && multiple && process.env.REVIEW_PREVIEW) {
      await page.getByText('3 SOL').waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: process.env.REVIEW_PREVIEW + '/home.png' })
    }
    const go = () => page.getByRole('navigation').getByRole('button', { name: 'Review' }).tap()
    await go()
    await page.locator('.reviewTotals').waitFor()
    assert.equal(await button('My wallet').count(), Number(linked))
    assert.equal(await button('Portfolio').count(), Number(multiple))
    assert.equal(await button('Main portfolio').count(), Number(multiple))
    assert.equal(await button('If held').count(), Number(linked || multiple))
    assert.equal(await page.locator('.balance').textContent(), linked ? '+$107.10' : '+$36.10')
    await page.evaluate(() => document.fonts.ready)
    // The same price history spans the entire chart, even across a benchmark gap.
    const chart = page.locator('svg.chart')
    const slider = page.getByRole('slider')
    if (width === 1280) {
      const plot = await chart.boundingBox()
      const decisions = await page.getByRole('heading', { name: 'Your decisions' }).boundingBox()
      assert(plot.x + plot.width < decisions.x)
    }
    const comparison = linked ? 'My wallet' : 'If held'
    for (const range of ['24H', '7D', '30D', 'All']) {
      await button(range).tap()
      assert.equal(await chart.locator('.practiceLine polyline').count(), 1)
      assert.equal(await chart.locator('.watchLine polyline').count(), 2)
      assert.doesNotMatch(await chart.innerHTML(), /NaN|undefined/)
      await slider.tap()
      assert.match(
        await slider.getAttribute('aria-valuetext'),
        new RegExp('Practice .*' + comparison + ' unavailable'),
      )
      assert.equal(await chart.locator('g:has(> line) .watchLine circle').count(), 0)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      if (process.env.REVIEW_PREVIEW && range === 'All')
        await page.screenshot({ path: process.env.REVIEW_PREVIEW + '/gap-' + width + '.png' })
      await slider.press('Home')
      assert.match(await slider.getAttribute('aria-valuetext'), /Practice .*\$1,174/)
      assert.equal(await chart.locator('g:has(> line) .watchLine circle').count(), 1)
      await slider.press('Escape')
    }
    await slider.blur()
    if (process.env.REVIEW_PREVIEW)
      await page.screenshot({
        path: process.env.REVIEW_PREVIEW + '/' + linked + '-' + multiple + '.png',
      })
    const sides = page.locator('.reviewTotals .row')
    const dialog = page.locator('dialog[open]')
    await sides.first().tap()
    await dialog.getByText('3 SOL').waitFor()
    await page.keyboard.press('Escape')
    await sides.last().tap()
    await dialog
      .getByText(linked ? '1 SOL' : '1', { exact: true })
      .first()
      .waitFor()
    await page.keyboard.press('Escape')
    if (multiple) {
      await button('Portfolio').tap()
      assert.equal(await dialog.locator('.practiceRows button').count(), 1)
      await dialog.getByText('Long-tail ideas').tap()
      await page.getByText('Ahead of Long-tail ideas').waitFor()
      assert.match(await page.locator('.balance').textContent(), /pts/)
      if (process.env.REVIEW_PREVIEW)
        await page.screenshot({ path: process.env.REVIEW_PREVIEW + '/peer-' + width + '.png' })
      await sides.last().tap()
      await dialog.getByText('500 USDC').waitFor()
      await page.keyboard.press('Escape')
      await button('Main portfolio').tap()
      await dialog.getByText('Long-tail ideas').tap()
      await page.getByText('Behind Main portfolio').waitFor()
      assert.equal(await button('My wallet').count(), 0)
    }
    if (linked && !multiple) {
      await button('See all').tap()
      await button('Back to Review').tap()
      assert.equal(await button('My wallet').getAttribute('aria-pressed'), 'true')
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    assert.deepEqual(errors, [])
    await page.close()
  }
})

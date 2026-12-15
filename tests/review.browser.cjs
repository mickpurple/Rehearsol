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
  const start = now - 3650000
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
  const size = 37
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
      await page.screenshot({ path: process.env.REVIEW_PREVIEW + '/home-' + width + '.png' })
    }
    await button('1H').waitFor()
    assert.equal(await button('1H').getAttribute('aria-pressed'), 'true')
    await page.getByText(/\+\$50\.15 1H/).waitFor()
    const trend = page.locator('svg.chart .trend')
    const firstX = async () => parseFloat((await trend.getAttribute('d')).slice(1))
    assert.ok((await firstX()) < 12)
    assert.equal(await trend.evaluate((el) => getComputedStyle(el).strokeWidth), '4px')
    assert.match(await page.locator('svg.chart .chartArea').getAttribute('fill'), /^url\(#/)
    const balance = await page.locator('.amount').innerText()
    await button('24H').tap()
    assert.ok((await firstX()) > 325)
    assert.equal(await page.locator('.amount').innerText(), balance)
    await page.getByText(/\+\$57\.10 since/).waitFor()
    await button('All').tap()
    assert.equal(await firstX(), 4)
    const go = () => page.getByRole('navigation').getByRole('button', { name: 'Review' }).tap()
    await go()
    await page.locator('.reviewTotals').waitFor()
    assert.equal(await button('My wallet').count(), Number(linked))
    assert.equal(await button('Portfolio').count(), Number(multiple))
    assert.equal(await button('Main portfolio').count(), Number(multiple))
    assert.equal(await button('If held').count(), Number(linked || multiple))
    assert.equal(await button('1H').getAttribute('aria-pressed'), 'true')
    assert.equal(await page.locator('.balance').textContent(), linked ? '+$98.75' : '+$29.75')
    await page.evaluate(() => document.fonts.ready)
    // The same price history spans the entire chart, even across a benchmark gap.
    const chart = page.locator('svg.chart')
    assert.deepEqual(
      await chart
        .locator('path, circle')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('class') ?? node.tagName)),
      ['chartArea', 'trend', 'trend', 'trend', 'circle', 'circle'],
    )
    const slider = page.getByRole('slider')
    if (width === 1280) {
      const plot = await chart.boundingBox()
      const decisions = await page.getByRole('heading', { name: 'Your decisions' }).boundingBox()
      assert(plot.x + plot.width < decisions.x)
    }
    const comparison = linked ? 'My wallet' : 'If held'
    for (const range of ['1H', '24H', '7D', '30D', 'All']) {
      await button(range).tap()
      assert.equal(await chart.locator('.practiceLine .trend').count(), 1)
      assert.equal(await chart.locator('.watchLine .trend').count(), 2)
      assert.doesNotMatch(await chart.innerHTML(), /NaN|undefined/)
      const path = await chart.locator('.practiceLine .trend').getAttribute('d')
      assert.match(path, /^M.* C/)
      const x = parseFloat(path.slice(1))
      if (range === '1H' || range === 'All') assert(x < 12)
      else {
        const hours = { '24H': 24, '7D': 168, '30D': 720 }[range]
        assert(Math.abs(x - (342 - (338 * 3650000) / (hours * 3600000))) < 0.25)
        assert.equal(await page.locator('.balance').textContent(), linked ? '+$107.10' : '+$36.10')
      }
      await slider.tap()
      if (range !== '1H' && range !== 'All') {
        assert.equal(await slider.getAttribute('aria-valuetext'), 'No observation here')
        await slider.press('Home')
        for (let i = 0; i < 10; i++) await slider.press('ArrowRight')
      }
      assert.match(
        await slider.getAttribute('aria-valuetext'),
        new RegExp('Practice .*' + comparison + ' unavailable'),
      )
      assert.equal(await chart.locator('g:has(> line) .watchLine circle').count(), 0)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      if (process.env.REVIEW_PREVIEW && range === 'All')
        await page.screenshot({ path: process.env.REVIEW_PREVIEW + '/gap-' + width + '.png' })
      await slider.press('Home')
      assert.match(
        await slider.getAttribute('aria-valuetext'),
        range === '1H' ? /Practice .*\$1,180/ : /Practice .*\$1,174/,
      )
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
      assert.equal(await button('All').getAttribute('aria-pressed'), 'true')
      assert.match(await page.locator('.balance').textContent(), /pts/)
      if (process.env.REVIEW_PREVIEW)
        await page.screenshot({ path: process.env.REVIEW_PREVIEW + '/peer-' + width + '.png' })
      await sides.last().tap()
      await dialog.getByText('500 USDC').waitFor()
      await page.keyboard.press('Escape')
      await button('Main portfolio').tap()
      await dialog.getByText('Long-tail ideas').tap()
      await page.getByText('Behind Main portfolio').waitFor()
      assert.equal(await button('1H').getAttribute('aria-pressed'), 'true')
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

// Run like tabs.browser.cjs against a local build. All API calls use fixtures.
const test = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')

test('Explore requests ranges on demand and reuses them across gestures, races and navigation', async (t) => {
  const { SOL, USD } = await import('../lib/tokens.ts')
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 800 }, hasTouch: true })
  page.setDefaultTimeout(5000)
  const requests = []
  const delayed = Promise.withResolvers()
  const pending = Promise.withResolvers()
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    const time = Date.now()
    if (url.pathname === '/api/market')
      return route.fulfill({ json: { [SOL]: { usd: 100, time }, [USD]: { usd: 1, time } } })
    if (url.pathname !== '/api/chart') return route.fulfill({ json: [] })
    const range = url.searchParams.get('range')
    if (!range) return route.fulfill({ json: [99, 100] })
    requests.push(range)
    if (range === '7D') {
      pending.resolve()
      await delayed.promise
    }
    if (range === '90D' && requests.filter((r) => r === range).length === 1)
      return route.fulfill({ status: 503, json: { error: 'Unavailable' } })
    const step = range === '1H' || range === '24H' ? 300000 : range === '90D' ? 86400000 : 3600000
    const points = [
      [time - 2 * step, range === '1H' ? 80 : 0.00000123],
      [time - step, 2],
      [time, 3],
    ]
    return route.fulfill({ json: { step, points, candle: range === '90D' ? 'day' : undefined } })
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const open = () =>
    page
      .getByRole('button', { name: /Solana SOL/ })
      .first()
      .click()
  await page.goto('http://127.0.0.1:' + Number(process.argv[2] || 3210))
  await button('Start with virtual money').click()
  await button('Start practicing').click()
  await button('Explore').click()
  await page.locator('.sparkline path').first().waitFor()
  assert.deepEqual(requests, [])
  await open()
  const slider = page.getByRole('slider')
  await slider.waitFor()
  assert.equal(await button('1H').getAttribute('aria-pressed'), 'true')
  assert.match(await page.locator('.unitPrice + .intro').innerText(), /\+25\.00%\s*since/)
  const start = () => page.locator('svg.chart rect').first().getAttribute('x').then(Number)
  assert.ok((await start()) > 270)
  await slider.tap({ position: { x: 2, y: 20 } })
  assert.equal(await slider.getAttribute('aria-valuetext'), 'No observation here')
  await button('24H').click()
  await slider.waitFor()
  assert.ok((await start()) > 330)
  assert.doesNotMatch(await page.locator('.unitPrice + .intro').innerText(), /\+25\.00%/)
  await slider.press('Home')
  assert.match(await page.locator('figcaption').innerText(), /0\.00000123/)
  await slider.press('ArrowRight')
  assert.match(await slider.getAttribute('aria-valuetext'), /SOL \$2.00/)
  await slider.hover()
  assert.deepEqual(requests, ['1H', '24H'])
  await button('7D').click()
  await pending.promise
  await button('30D').click()
  await slider.waitFor()
  delayed.resolve()
  await button('7D').click()
  await slider.waitFor()
  assert.match(await slider.getAttribute('aria-label'), /7D/)
  await button('90D').click()
  await button('Chart unavailable · Retry').click()
  await slider.press('End')
  assert.match(await slider.getAttribute('aria-valuetext'), /Day starting .*SOL close/)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
  await button('30D').click()
  await slider.waitFor()
  await button('Back').click()
  await open()
  await slider.waitFor()
  assert.equal(await button('1H').getAttribute('aria-pressed'), 'true')
  assert.deepEqual(requests, ['1H', '24H', '7D', '30D', '90D', '90D'])
})

// Run with the same local setup as tabs.browser.cjs. No provider traffic.
const assert = require('node:assert/strict')
const test = require('node:test')
const { chromium } = require('playwright-core')

test('missed checks persist, chart inspection respects gaps and privacy, and mentor requests are optional', async (t) => {
  const { SOL, USD, known } = await import('../lib/tokens.ts')
  const { newBook } = await import('../lib/portfolios.ts')
  const { observe } = await import('../lib/dashboard.ts')
  const { fresh, settle } = await import('../lib/session.ts')
  const now = Date.now()
  const hour = 3600000
  const start = now - 9 * 24 * hour
  const marks = (time) => ({ [SOL]: { usd: 100, time }, [USD]: { usd: 1, time } })
  let session = observe({ ...fresh(), since: start }, marks(start), start)
  for (let i = 0; i < 5; i++) {
    const time = start + i * 1000
    session = settle(
      session,
      known[SOL],
      { input: USD, output: SOL, amount: 100, received: 1, time },
      marks(time),
      time,
      { reason: 'dip', note: 'private' },
    )
  }
  session.ticks = [start, now - 120000, now - 60000].map((time, i) => ({
    time,
    practice: 980 + i * 10,
    held: 1000,
  }))
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 800 }, hasTouch: true })
  page.setDefaultTimeout(5000)
  const mentor = []
  const pending = { pattern: Promise.withResolvers(), timing: Promise.withResolvers() }
  const history = []
  await page.route('**/api/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (path === '/api/market') return route.fulfill({ json: marks(Date.now()) })
    if (path === '/api/chart' && req.url().includes('range='))
      return route.fulfill({
        json: {
          points: [
            [now - 300000, 99],
            [now, 100],
          ],
          step: 300000,
        },
      })
    if (path === '/api/history') {
      const query = req.postDataJSON()
      history.push(query)
      const rows = [1, 24, 168].map((h) => [
        start + h * hour + 10000,
        query.mints.map((mint) => (mint === USD ? 1 : h === 1 ? 110 : 90)),
      ])
      return route.fulfill({ json: { rows } })
    }
    if (path === '/api/mentor') {
      mentor.push(req.postDataJSON())
      await pending[req.postDataJSON().topic]?.promise
      if (req.postDataJSON().topic !== 'timing') return route.fulfill({ status: 503, json: {} })
      return route.fulfill({
        json: {
          reflection: {
            explanation: 'The same trade can look different at each check as prices change.',
            question: 'What price did you have in mind when you saw a dip?',
          },
        },
      })
    }
    return route.fulfill({ json: [] })
  })
  const book = newBook(session)
  const main = book.portfolios[0]
  book.wallet = {
    address: 'watch-only-fixture',
    holdings: { [USD]: 1025 },
    tokens: [],
    time: now,
    metadataFailed: false,
    omitted: 0,
  }
  main.mirror = book.wallet.address
  main.ticks[0].wallet = 980
  main.ticks[2].wallet = 1020
  book.portfolios.push({
    ...main,
    id: 'peer',
    name: 'Second',
    mirror: undefined,
    trades: [],
    holdings: { [USD]: 1000 },
    ticks: [
      { time: start, practice: 1000 },
      { time: now - 60000, practice: 1000 },
    ],
  })
  await page.addInitScript(
    (book) => localStorage.setItem('rehearsol.v2', JSON.stringify(book)),
    book,
  )
  await page.goto('http://127.0.0.1:' + Number(process.argv[2] || 3210))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const slider = page.getByRole('slider')
  await slider.waitFor()
  await page.waitForFunction(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('rehearsol')
      r.onsuccess = () => resolve(r.result)
    })
    const book = await new Promise((resolve) => {
      const r = db.transaction('books').objectStore('books').get('rehearsol.v2')
      r.onsuccess = () => resolve(JSON.parse(r.result))
    })
    db.close()
    const p = book.portfolios[0]
    return (
      p.trades.every((t) => Object.keys(t.checkpoints || {}).length === 3) && p.ticks.length === 4
    )
  })
  assert.ok(history.every((query) => Object.keys(query).sort().join() === 'before,from,mints'))
  await slider.tap()
  await page.getByText('No observation here').waitFor()
  for (const range of ['7D', '30D', 'All', '24H']) await button(range).tap()
  await slider.tap({ position: { x: 2, y: 20 } })
  await page.getByText('No observation here').waitFor()
  await slider.press('Home')
  assert.match(await page.locator('figcaption').innerText(), /Practice \$990/)
  await slider.press('End')
  assert.match(await slider.getAttribute('aria-valuetext'), /1,000/)
  await slider.press('ArrowLeft')
  assert.equal(await slider.getAttribute('aria-valuenow'), '1')
  await page.getByRole('navigation').getByRole('button', { name: 'Review' }).click()
  assert.equal(await button('My wallet').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.balance').innerText(), '−$5.00')
  await button('All').click()
  assert.equal(await page.locator('.balance').innerText(), '−$25.00')
  await button('If held').click()
  await slider.press('Home')
  assert.match(await slider.getAttribute('aria-valuetext'), /Practice .*If held/)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
  await button('Hide amounts').click()
  assert.equal(await slider.count(), 0)
  assert.equal(await button('24H').count(), 0)
  await button('Show amounts').click()
  await button('Portfolio').click()
  await page
    .locator('dialog[open]')
    .getByRole('button', { name: /Second/ })
    .click()
  await button('24H').click()
  await slider.press('Home')
  assert.match(await slider.getAttribute('aria-valuetext'), /Main portfolio .*%, Second 0.00%/)
  assert.equal(await slider.getAttribute('aria-valuemax'), '1')
  await button('My wallet').click()
  await button('24H').click()
  await slider.press('Home')
  assert.match(await slider.getAttribute('aria-valuetext'), /Practice \$990.*My wallet unavailable/)
  await slider.press('ArrowRight')
  assert.match(await slider.getAttribute('aria-valuetext'), /My wallet \$1,020/)
  assert.equal(await slider.getAttribute('aria-valuemax'), '2')
  // The chart reading must not move this target between pointer down and up.
  await button('See all').click()
  await page.getByRole('heading', { name: 'Trades', exact: true }).waitFor()
  const pattern = page.getByRole('button', { name: /5 of 5 buys tagged/ })
  await pattern.waitFor()
  assert.equal(mentor.length, 0)
  const lesson = page.locator('.mentor .lesson')
  async function expandPending(button, topic, card) {
    await Promise.all([page.waitForRequest('**/api/mentor'), button.click()])
    const status = card.getByRole('status')
    await status.getByText('Preparing your insight…').waitFor()
    assert.equal(await status.locator('p, strong').count(), 0)
    pending[topic].resolve()
    await status.locator('strong').waitFor()
    assert.doesNotMatch(await status.innerText(), /Preparing your insight/)
  }
  await expandPending(pattern, 'pattern', lesson)
  assert.deepEqual(mentor, [{ topic: 'pattern', side: 'buy', reason: 'dip', outcome: 'behind' }])
  assert.match(await lesson.innerText(), /What did you count as a dip across these purchases/)
  assert.equal((await lesson.innerText()).split('?').length, 2)
  if (process.env.MENTOR_PREVIEW)
    await page.screenshot({ path: process.env.MENTOR_PREVIEW + '/history.png' })
  await pattern.click()
  await page
    .getByRole('button', { name: /Bought SOL/ })
    .first()
    .click()
  const sheet = page.locator('dialog[open]')
  const timing = sheet.locator('.mentor button')
  assert.match(await timing.innerText(), /\$10.00 ahead after 1 hour.*\$10.00 behind after 7 days/)
  assert.equal(mentor.length, 1)
  await expandPending(timing, 'timing', sheet.locator('.mentor .lesson'))
  await sheet.getByText(/AI explanation/).waitFor()
  assert.deepEqual(mentor[1], { topic: 'timing', side: 'buy', reason: 'dip' })
  assert.equal(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth), true)
  if (process.env.MENTOR_PREVIEW)
    await page.screenshot({ path: process.env.MENTOR_PREVIEW + '/timing.png' })
  await timing.click()
  await timing.click()
  await sheet.getByText(/AI explanation/).waitFor()
  assert.equal(mentor.length, 2)

  // A different intent on a new order starts with a fresh, local warning.
  await button('View SOL').click()
  await button('Practice buy').click()
  await sheet.getByLabel('Amount', { exact: true }).fill('100')
  await sheet.getByText('Add trade intent').click()
  await button('Testing an idea').click()
  await sheet.getByLabel('Private trade note').fill('private draft')
  await sheet.locator('.intent summary').click()
  const warning = sheet.locator('.mentor.caution button')
  assert.match(await warning.innerText(), /from 50% to about 60%/)
  assert.equal(mentor.length, 2)
  await Promise.all([page.waitForResponse('**/api/mentor'), warning.click()])
  assert.deepEqual(mentor[2], { topic: 'concentration', side: 'buy', reason: 'experiment' })
  await sheet.getByText(/use for this experiment/).waitFor()
  assert.equal(await sheet.getByText(/AI explanation/).count(), 0)
  if (process.env.MENTOR_PREVIEW)
    await page.screenshot({ path: process.env.MENTOR_PREVIEW + '/warning.png' })
})

test('a delayed history response cannot undo a reset in another tab', async (t) => {
  const { SOL, USD } = await import('../lib/tokens.ts')
  const { newBook } = await import('../lib/portfolios.ts')
  const book = newBook()
  const filledAt = Date.now() - 7200000
  const p = book.portfolios[0]
  delete p.pendingUSD
  p.holdings = { [USD]: 900, [SOL]: 1 }
  p.since = filledAt
  p.trades = [{ input: USD, output: SOL, amount: 100, received: 1, time: filledAt, filledAt }]
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const context = await browser.newContext()
  context.setDefaultTimeout(5000)
  const first = await context.newPage()
  const second = await context.newPage()
  const url = 'http://127.0.0.1:' + Number(process.argv[2] || 3210)
  const release = Promise.withResolvers()
  const pending = Promise.withResolvers()
  await first.addInitScript((book) => {
    localStorage.setItem('rehearsol.v2', JSON.stringify(book))
    // Simulate a missed notification so the stale tab actually attempts the write.
    window.BroadcastChannel = class {
      close() {}
      postMessage() {}
    }
  }, book)
  await context.route('**/api/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (path === '/api/market') {
      const time = Date.now()
      return route.fulfill({ json: { [USD]: { usd: 1, time }, [SOL]: { usd: 100, time } } })
    }
    if (path === '/api/history') {
      if (req.frame().page() === first) {
        pending.resolve()
        await release.promise
        return route.fulfill({
          json: {
            rows: [
              [filledAt + 3600000, req.postDataJSON().mints.map((m) => (m === USD ? 1 : 120))],
            ],
          },
        })
      }
      return route.fulfill({ json: { rows: [] } })
    }
    return route.fulfill({ json: [] })
  })
  await first.goto(url)
  await pending.promise
  await second.goto(url)
  const click = (name) => second.getByRole('button', { name, exact: true }).click()
  await click('Settings')
  await click('Manage portfolios')
  await second
    .locator('dialog[open]')
    .getByRole('button', { name: /Main portfolio/ })
    .click()
  await click('Reset practice balance')
  await click('Reset practice portfolio')
  await second.getByText('1,000 USDC', { exact: true }).waitFor()
  release.resolve()
  await first.getByText('1,000 USDC', { exact: true }).waitFor()
  await second.reload()
  await second.getByText('1,000 USDC', { exact: true }).waitFor()
  assert.equal(await second.getByText(/Bought SOL/).count(), 0)
})

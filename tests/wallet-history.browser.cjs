// Run like review.browser.cjs. Two real tabs share IndexedDB, all provider data is synthetic.
const assert = require('node:assert/strict')
const test = require('node:test')
const { chromium } = require('playwright-core')
const url = 'http://127.0.0.1:' + Number(process.argv[2] || 3210)
const button = (page, name) => page.getByRole('button', { name, exact: true })
const review = (page) =>
  page.getByRole('navigation').getByRole('button', { name: 'Review' }).click()

async function readBook(waitForWallet = false) {
  const db = await new Promise((resolve) => {
    const r = indexedDB.open('rehearsol')
    r.onsuccess = () => resolve(r.result)
  })
  const book = await new Promise((resolve) => {
    const r = db.transaction('books').objectStore('books').get('rehearsol.v2')
    r.onsuccess = () => resolve(JSON.parse(r.result))
  })
  db.close()
  if (waitForWallet)
    return book?.walletGaps?.length && book.portfolios[0].ticks.at(-1).wallet === 125
  return book
}

async function fixture(t, legacy = false) {
  const { SOL, USD } = await import('../lib/tokens.ts')
  const { fresh, mirrorWallet } = await import('../lib/session.ts')
  const { newBook } = await import('../lib/portfolios.ts')
  const start = Date.now() - 24 * 60000
  const address = require('bs58').default.encode(new Uint8Array(32).fill(7))
  const wallet = {
    address,
    time: start,
    holdings: { [SOL]: 1 },
    omitted: 0,
    metadataFailed: false,
    tokens: [],
  }
  const copy = mirrorWallet({ ...fresh(), wallet }, wallet, 100, {
    [SOL]: { usd: 100, time: start },
  })
  copy.since = copy.ledger.since = start
  copy.ticks = [{ time: start, practice: 100, held: 100, wallet: 100 }]
  const book = newBook(copy)
  book.portfolios.push({ ...book.portfolios[0], id: 'peer', name: 'Second copy' })
  if (legacy) {
    // The old format retained a recent wallet and the original copy ledger, but no gap pairs.
    book.wallet = { ...wallet, time: Date.now(), holdings: { [USD]: 125 } }
    copy.ticks.push(
      { time: start + 500, practice: 100, held: 100 },
      { time: start + 1500, practice: 100, held: 100, wallet: 100 },
      { time: book.wallet.time, practice: 110, held: 110, wallet: 125 },
    )
  }
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const context = await browser.newContext({ viewport: { width: 390, height: 840 } })
  context.setDefaultTimeout(6500)
  const pending = Promise.withResolvers()
  const requests = []
  const errors = []
  context.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)))
  await context.route('**/api/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const time = Date.now()
    if (path === '/api/market')
      return route.fulfill({ json: { [SOL]: { usd: 110, time }, [USD]: { usd: 1, time } } })
    if (path === '/api/wallet')
      return route.fulfill({ json: { ...wallet, holdings: { [USD]: 125 } } })
    if (path === '/api/history') {
      const query = req.postDataJSON()
      assert.deepEqual(Object.keys(query).sort(), ['before', 'from', 'mints'])
      assert.ok(!req.postData().includes(address))
      const rows = [1, 2, 3, 4, 5].map((i) => [
        start + i * 240000,
        query.mints.map((m) => (m === SOL && i !== 4 ? 104 + i : m === USD && i !== 3 ? 1 : null)),
      ])
      return route.fulfill({ json: { rows } })
    }
    if (path === '/api/wallet/history') {
      requests.push(req.postDataJSON())
      if ((await pending.promise) === 429)
        return route.fulfill({ status: 429, json: { error: 'Rate limited' } })
      return route.fulfill({
        json: { changes: [{ time: start + 600000, delta: { [SOL]: -1, [USD]: 125 } }] },
      })
    }
    return route.fulfill({ json: [] })
  })
  const first = await context.newPage()
  await first.addInitScript(
    (book) => localStorage.setItem('rehearsol.v2', JSON.stringify(book)),
    book,
  )
  await first.goto(url)
  await button(first, 'Practice trade').waitFor()
  if (!legacy) await first.waitForFunction(readBook, true)
  assert.equal(requests.length, 0)
  return { context, first, requests, pending, errors, start, address }
}

test('Review recovers across tabs and copies, preserves both lines and keeps estimates out of observations', async (t) => {
  const { context, first, requests, pending, errors, start, address } = await fixture(t)
  const second = await context.newPage()
  await second.goto(url)
  await Promise.all([review(first), review(second)])
  await Promise.all([first, second].map((page) => page.locator('.reviewTotals').waitFor()))
  pending.resolve()
  for (const page of [first, second]) {
    await page.getByText(/estimated from Helius/).waitFor()
    assert.equal(await page.locator('.balance').innerText(), '−$15.00')
    const slider = page.getByRole('slider')
    await slider.press('Home')
    for (const pattern of [
      /Practice .*105.*My wallet .*105/,
      /Practice .*106.*My wallet .*106/,
      /Practice .*107.*My wallet unavailable/,
      /Practice unavailable.*My wallet .*125/,
      /Practice .*109.*My wallet .*125/,
    ]) {
      await slider.press('ArrowRight')
      assert.match(await slider.getAttribute('aria-valuetext'), pattern)
    }
    assert.doesNotMatch(await page.locator('svg.chart').innerHTML(), /NaN|undefined/)
    await button(page, 'If held').click()
    assert.equal(await page.getByText(/estimated from Helius/).count(), 0)
  }
  await button(second, 'Main portfolio').click()
  await second.locator('dialog[open]').getByText('Second copy').click()
  await button(second, 'My wallet').click()
  await second.getByText(/estimated from Helius/).waitFor()
  await second.reload()
  await review(second)
  await second.getByText(/estimated from Helius/).waitFor()
  assert.equal(requests.length, 1)
  assert.deepEqual(Object.keys(requests[0]).sort(), ['address', 'from', 'to'])
  assert.equal(requests[0].address, address)
  assert.equal(requests[0].from, start)
  const saved = await first.evaluate(readBook)
  assert.equal(saved.walletGaps[0].changes.length, 1)
  for (const p of saved.portfolios) {
    assert.equal(p.ticks[0].wallet, 100)
    assert.equal(p.ticks.at(-1).wallet, 125)
    assert.ok(!p.ticks.some((t) => t.time > start && t.time < start + 23 * 60000))
    assert.deepEqual(p.trades, [])
  }
  assert.deepEqual(errors, [])
})

test('disconnect in a second tab discards delayed wallet history', async (t) => {
  const { context, first, pending, errors } = await fixture(t)
  const second = await context.newPage()
  await second.goto(url)
  const started = first.waitForRequest('**/api/wallet/history')
  await review(first)
  await started
  await button(second, 'Settings').click()
  await button(second, 'Remove watched wallet').click()
  await button(first, 'My wallet').waitFor({ state: 'detached' })
  const finished = first.waitForResponse('**/api/wallet/history')
  pending.resolve()
  await finished
  await first.reload()
  await review(first)
  const saved = await first.evaluate(readBook)
  assert.equal(saved.wallet, undefined)
  assert.equal(saved.walletGaps, undefined)
  assert.equal(await button(first, 'My wallet').count(), 0)
  assert.deepEqual(errors, [])
})

test('rate limits leave practice visible, preserve real balances and suppress duplicate retries', async (t) => {
  const { first, requests, pending, errors } = await fixture(t)
  pending.resolve(429)
  const limited = first.waitForResponse('**/api/wallet/history')
  await review(first)
  assert.equal((await limited).status(), 429)
  const slider = first.getByRole('slider')
  await slider.press('Home')
  await slider.press('ArrowRight')
  assert.match(await slider.getAttribute('aria-valuetext'), /Practice .*105.*My wallet unavailable/)
  await button(first, 'If held').click()
  await button(first, 'My wallet').click()
  await first.reload()
  await review(first)
  await first.locator('.reviewTotals').waitFor()
  assert.equal(await first.locator('.balance').innerText(), '−$15.00')
  assert.equal((await first.evaluate(readBook)).walletGaps[0].changes, undefined)
  assert.equal(requests.length, 1)
  assert.deepEqual(errors, [])
})

test('a pre-upgrade mirror recovers older price slots and drops transient refresh breaks only in Review', async (t) => {
  const { first, pending, requests, errors, start } = await fixture(t, true)
  pending.resolve()
  await review(first)
  await first.getByText(/estimated from Helius/).waitFor()
  const slider = first.getByRole('slider')
  await slider.press('Home')
  await slider.press('ArrowRight')
  assert.match(await slider.getAttribute('aria-valuetext'), /My wallet .*100/)
  await slider.press('ArrowRight')
  assert.match(await slider.getAttribute('aria-valuetext'), /Practice .*105.*My wallet .*105/)
  const saved = await first.evaluate(readBook)
  assert.equal(saved.portfolios[0].ticks[1].wallet, undefined)
  assert.equal(saved.walletGaps[0].changes.length, 1)
  assert.equal(requests[0].from, start)
  await first.reload()
  await review(first)
  await first.getByText(/estimated from Helius/).waitFor()
  assert.equal(requests.length, 1)
  assert.deepEqual(errors, [])
})

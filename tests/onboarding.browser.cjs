// Run like tabs.browser.cjs. No real addresses, prices or trades.
const assert = require('node:assert/strict')
const test = require('node:test')
const { chromium } = require('playwright-core')
const url = 'http://127.0.0.1:' + Number(process.argv[2] || 3210)
const button = (p, name) => p.getByRole('button', { name, exact: true })
const click = (p, name) => button(p, name).click()
const welcome = (p) => button(p, 'Start with virtual money')
async function saved(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const open = indexedDB.open('rehearsol')
      open.onsuccess = () => resolve(open.result)
    })
    const request = db.transaction('books').objectStore('books').get('rehearsol.v2')
    return new Promise((resolve) => {
      request.onsuccess = () => {
        db.close()
        resolve(JSON.parse(request.result ?? 'null'))
      }
    })
  })
}
async function shot(p, name) {
  assert.equal(
    await p.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('dialog[open]')].every((d) => d.scrollWidth <= d.clientWidth),
    ),
    true,
  )
  if (process.env.ONBOARDING_SCREENSHOTS)
    await p.screenshot({
      path: process.env.ONBOARDING_SCREENSHOTS + '/' + name + '.png',
      animations: 'disabled',
    })
}
async function fixture(t, width = 390) {
  const { SOL, USD } = await import('../lib/tokens.ts')
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const context = await browser.newContext({
    viewport: { width, height: width === 320 ? 668 : 844 },
  })
  context.setDefaultTimeout(6000)
  const calls = []
  let reads = 0
  await context.route('**/api/**', (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      time = Date.now()
    calls.push([path, req.method()])
    if (path === '/api/market')
      return route.fulfill({ json: { [SOL]: { usd: 100, time }, [USD]: { usd: 1, time } } })
    if (path === '/api/wallet') {
      reads++
      if (reads === 1) return route.fulfill({ status: 503, json: { error: 'Wallet unavailable' } })
      return route.fulfill({
        json: {
          address: req.postDataJSON().address,
          holdings: reads === 2 ? {} : { [SOL]: 3, [USD]: 625 },
          tokens: [],
          omitted: 2,
          metadataFailed: false,
        },
      })
    }
    if (path === '/api/quote') {
      const { amount } = req.postDataJSON()
      return route.fulfill({
        json: { input: USD, output: SOL, amount, received: amount / 100, time },
      })
    }
    return route.fulfill({ json: [] })
  })
  return { context, p: await context.newPage(), calls, SOL, USD }
}

test('Welcome, virtual funding, first fill and Review', async (t) => {
  const { p, calls, USD } = await fixture(t, 320)
  await p.goto(url)
  await welcome(p).waitFor()
  assert.equal(await p.locator('.brand').innerText(), 'Rehearsol')
  assert.equal(await p.title(), 'Rehearsol · What if you traded differently?')
  // The shared SVG must paint, even on first launch with an empty cache.
  await p.waitForFunction(() => document.querySelector('.brand .spark use')?.getBBox().width > 0)
  await p.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [390, 758],
    [430, 932],
    [320, 668],
  ]) {
    await p.setViewportSize({ width, height })
    await shot(p, 'welcome-' + width)
  }
  await click(p, 'Replay example week')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await p.locator('.exampleWeek svg').evaluate((el) => el.getAnimations().length), 0)
  assert.deepEqual(calls, [])
  await welcome(p).click()
  await p.keyboard.press('Escape')
  await welcome(p).click()
  await click(p, 'Custom')
  const input = p.getByLabel('Starting dollars')
  for (const value of ['0', '10000001', '1.234', '1e3']) {
    await input.fill(value)
    assert(await button(p, 'Start practicing').isDisabled())
  }
  await input.fill('275.50')
  await shot(p, 'balance')
  await click(p, 'Start practicing')
  await p.getByText('275.5 USDC', { exact: true }).waitFor()
  assert.equal(await p.locator('header .brand').innerText(), 'Rehearsol')
  await shot(p, 'first-home')
  await click(p, 'Explore tokens')
  await click(p, 'Home')
  await click(p, 'Practice trade')
  await p
    .locator('dialog')
    .getByRole('button', { name: /Solana/ })
    .click()
  await p.getByLabel('Amount', { exact: true }).fill('25')
  await click(p, 'Review quote')
  await click(p, 'Confirm practice buy')
  const toast = p.locator('.toast')
  await button(toast, 'View trade').waitFor()
  await shot(p, 'filled')
  await click(toast, 'Review')
  await p.getByText('Your decisions', { exact: true }).waitFor()
  await p.reload()
  await button(p, 'Practice trade').waitFor()
  assert.equal(await button(p, 'Explore tokens').count(), 0)
  const book = await saved(p)
  assert.equal(book.portfolios.length, 1)
  assert.equal(book.portfolios[0].holdings[USD], 250.5)
  assert.equal(book.portfolios[0].trades.length, 1)
})

test('Wallet retry, empty state, refresh, Phantom, and subsequent copy', async (t) => {
  const { p, SOL, calls } = await fixture(t)
  await p.addInitScript((key) => {
    window.phantom = { solana: { connect: async () => ({ publicKey: key }) } }
  }, SOL)
  await p.goto(url)
  await click(p, 'Mirror my wallet')
  await p.getByLabel('Public address').fill(SOL)
  await click(p, 'View wallet')
  await p.getByText('Wallet unavailable').waitFor()
  await click(p, 'View wallet')
  await p.getByText('No supported holdings to copy.').waitFor()
  await click(p, 'Retry wallet')
  await button(p, 'Copy to practice').waitFor()
  assert.equal(await saved(p), null)
  assert(!calls.some(([path, method]) => path === '/api/market' && method === 'POST'))
  await p.reload()
  await click(p, 'Mirror my wallet')
  await click(p, 'Connect Phantom')
  await p.getByText(/2 assets excluded/).waitFor()
  await shot(p, 'wallet')
  await click(p, 'Copy to practice')
  await button(p, 'Practice trade').waitFor()
  const book = await saved(p)
  assert.equal(book.portfolios.length, 1)
  assert.equal(book.portfolios[0].mirror, SOL)
  assert.equal(book.portfolios[0].start, 925)
  await click(p, 'Dismiss first trade prompt')
  await button(p, 'Explore tokens').waitFor({ state: 'hidden' })
  await p.reload()
  await button(p, 'Practice trade').waitFor()
  assert.equal(await button(p, 'Explore tokens').count(), 0)
  await p.getByRole('navigation').getByText('Review').click()
  await p.getByText('My wallet', { exact: true }).first().waitFor()
  await click(p, 'Home')
  await click(p, 'Practice balance')
  await p.locator('dialog .walletIcon').click()
  await click(p, 'Copy to practice')
  await click(p, 'Create practice copy')
  await button(p, 'Practice trade').waitFor()
  const next = await saved(p)
  assert.equal(next.portfolios.length, 2)
  assert.equal(next.portfolios[0].since, book.portfolios[0].since)
  assert.equal(next.activeId, next.portfolios[1].id)
})

test('Stale setup cannot replace the winning tab even without notifications', async (t) => {
  const { context, p } = await fixture(t)
  await context.addInitScript(() => {
    window.BroadcastChannel = class {
      close() {}
      postMessage() {}
    }
  })
  const b = await context.newPage()
  for (const tab of [p, b]) {
    await tab.goto(url)
    await welcome(tab).click()
  }
  await click(p, '$500')
  await click(p, 'Start practicing')
  await p.getByText('500 USDC', { exact: true }).waitFor()
  await click(b, 'Start practicing')
  await b.getByText('500 USDC', { exact: true }).waitFor()
  assert.deepEqual(
    (await saved(b)).portfolios.map((item) => item.start),
    [500],
  )
})

test('A v1 session skips Welcome and keeps its original budget', async (t) => {
  const { p } = await fixture(t)
  const { fresh } = await import('../lib/session.ts')
  await p.addInitScript(
    (data) => localStorage.setItem('rehearsol.v1', JSON.stringify(data)),
    fresh(125),
  )
  await p.goto(url)
  await p.getByText('125 USDC', { exact: true }).waitFor()
  assert.equal(await welcome(p).count(), 0)
  assert.equal(await button(p, 'Explore tokens').count(), 0)
})

test('Aborted setup can retry without leaving a saved default', async (t) => {
  const { p } = await fixture(t)
  await p.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function () {
      IDBObjectStore.prototype.put = put
      throw new DOMException('Full', 'QuotaExceededError')
    }
  })
  await p.goto(url)
  await welcome(p).click()
  await click(p, 'Start practicing')
  await p.getByText(/Storage is full/).waitFor()
  assert.equal(await saved(p), null)
  await click(p, 'Start practicing')
  await p.getByText('1,000 USDC', { exact: true }).waitFor()
  assert.equal((await saved(p)).portfolios.length, 1)
})

// Optional browser regression. Start the local app, then run node tests/tabs.browser.cjs [port].
// Requires Chrome and playwright-core on Node's module path. All provider responses are simulated.
const assert = require('node:assert/strict')
const test = require('node:test')
const { chromium } = require('playwright-core')

const url = 'http://127.0.0.1:' + Number(process.argv[2] || 3210)
const sol = 'So11111111111111111111111111111111111111112'
const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

function simulate(route) {
  const path = new URL(route.request().url()).pathname
  const time = Date.now()
  if (path === '/api/market')
    return route.fulfill({ json: { [sol]: { usd: 100, time }, [usdc]: { usd: 1, time } } })
  if (path === '/api/quote') {
    const { amount } = route.request().postDataJSON()
    return route.fulfill({
      json: { input: usdc, output: sol, amount, received: amount / 100, time },
    })
  }
  return route.fulfill({ json: [] })
}

const button = (page, name) => page.getByRole('button', { name, exact: true })
const dialog = (page) => page.locator('dialog[open]')

async function review(page, amount) {
  await button(page, 'Practice trade').click()
  await dialog(page)
    .getByRole('button', { name: /Solana/ })
    .click()
  await dialog(page).getByLabel('Amount', { exact: true }).fill(String(amount))
  await button(page, 'Review quote').click()
  await button(page, 'Confirm practice buy').waitFor()
}

async function confirm(page) {
  await button(page, 'Confirm practice buy').click()
}

async function reloadBalance(page, quantity) {
  await page.goto(url)
  await page.getByText(quantity + ' USDC', { exact: true }).waitFor()
}

test('concurrent confirmations and stale resets preserve committed trades across reloads', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  context.setDefaultTimeout(8000)
  await context.route('**/api/**', simulate)
  const tabs = await Promise.all([context.newPage(), context.newPage()])
  const [a, b] = tabs
  await Promise.all(tabs.map((p) => p.goto(url)))
  await button(a, 'Start with virtual money').click()
  await button(a, 'Start practicing').click()
  await button(b, 'Practice trade').waitFor()
  await Promise.all([review(a, 100), review(b, 200)])
  await Promise.all(tabs.map(confirm))
  await Promise.all(tabs.map((p) => dialog(p).waitFor({ state: 'hidden' })))
  await Promise.all(tabs.map((p) => reloadBalance(p, 700)))

  // Both quotes pass review. Only the first commit can afford the purchase.
  await Promise.all(tabs.map((p) => review(p, 600)))
  await Promise.all(tabs.map(confirm))
  await Promise.race(tabs.map((p) => dialog(p).waitFor({ state: 'hidden' })))
  const loser = (await dialog(a).count()) ? a : b
  await dialog(loser)
    .getByText(/Not enough|Insufficient/)
    .first()
    .waitFor()
  await Promise.all(tabs.map((p) => reloadBalance(p, 100)))

  await button(a, 'Settings').click()
  await button(a, 'Manage portfolios').click()
  await dialog(a)
    .getByRole('button', { name: /Main portfolio/ })
    .click()
  await button(a, 'Reset practice balance').click()
  await review(b, 25)
  await confirm(b)
  await dialog(b).waitFor({ state: 'hidden' })
  await button(a, 'Reset practice portfolio').click()
  await dialog(a)
    .getByText(/changed in another tab/)
    .waitFor()
  await reloadBalance(a, 75)
  await button(a, 'Practice history').click()
  const trades = a.locator('button.row').filter({ hasText: 'Bought SOL' })
  await trades.first().waitFor()
  assert.equal(await trades.count(), 4)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../lib/analysis.ts'
import { marketMints, observe } from '../lib/dashboard.ts'
import {
  warning,
  tradeInsight,
  portfolioInsight,
  patternInsight,
  walletInsight,
} from '../lib/insights.ts'
import { cleanIntent, horizons, markCheckpoints, grace } from '../lib/journal.ts'
import { parseContext } from '../lib/mentor.ts'
import { explain, readReflection } from '../lib/mentor-service.ts'
import { fresh, settle, restoreSession } from '../lib/session.ts'
import { known, SOL, USD } from '../lib/tokens.ts'
import { compareTrade } from '../lib/trades.ts'

const now = 10_000_000
const token = known[SOL]
const prices = (usd = 100, time = now, cash = 1) => ({
  [SOL]: { usd, change: 5, liquidity: 1e6, volume: 1e5, time },
  [USD]: { usd: cash, time },
})
const budget = () => observe(fresh(), prices(), now)
const buy = { input: USD, output: SOL, amount: 200, received: 2, time: now }
const preview = { session: budget(), prices: prices(), amount: 200, token, now, side: 'buy' }
const bought = () =>
  settle(budget(), token, buy, prices(), now, { reason: 'experiment', note: '  private idea  ' })

test('intent stays optional and local, and entry facts survive a reload', () => {
  assert.equal(cleanIntent({ note: '  ' }), undefined)
  assert.equal(cleanIntent({ note: 'a'.repeat(141) }).note.length, 140)
  assert.equal(settle(budget(), token, buy, prices(), now).trades[0].intent, undefined)
  const trade = restoreSession(JSON.stringify(bought())).trades[0]
  assert.deepEqual(trade.intent, { reason: 'experiment', note: 'private idea' })
  assert.deepEqual(trade.entry, {
    tokenUsd: 100,
    usdcUsd: 1,
    time: now,
    change: 5,
    liquidity: 1e6,
    volume: 1e5,
    before: 0,
    after: 0.2,
  })
  assert.equal(fresh(1000, bought()).trades.length, 0)
  assert.doesNotThrow(() => tradeInsight(buy, 20, 'SOL'))
  assert.equal(tradeInsight(trade, 20, 'SOL').context.reason, 'experiment')
})

test('a profitable partial sale can trail holding and keeps the original result', () => {
  const quote = { input: SOL, output: USD, amount: 1, received: 120, time: now }
  const s = settle(bought(), token, quote, prices(120), now, { reason: 'profit' })
  const sale = s.trades[0]
  assert.equal(sale.entry.realized, 20)
  assert.equal(sale.entry.before, 240 / 1040)
  assert.equal(sale.entry.after, 120 / 1040)
  const delta = compareTrade(sale, prices(130)).difference
  assert.equal(delta, -10)
  const lesson = tradeInsight(sale, delta, 'SOL')
  assert.equal(lesson.context.outcome, 'behind')
  assert.match(lesson.summary, /\+\$20.00.*\$10.00 more/)
  assert.equal(portfolioInsight(analyze(s, prices(130)), known, false).context.topic, 'profit')
})

test('warnings use existing holdings and the quoted quantities without counting a sale as another buy', () => {
  assert.equal(warning(preview), undefined)
  const session = bought()
  const order = { ...preview, session, amount: 100 }
  assert.match(warning(order).summary, /30%/)
  assert.equal(warning({ ...order, side: 'sell', amount: 1 }), undefined)
  assert.equal(warning({ ...order, hidden: true }), undefined)
  assert.equal(
    warning({ ...order, session: { ...session, holdings: { ...session.holdings, unpriced: 7 } } }),
    undefined,
  )
  const result = warning({ ...order, quote: { ...buy, amount: 100, received: 0.9 } })
  assert.equal(result.context.topic, 'quote')
  assert.match(result.summary, /10%/)
  assert.equal(result.details.length, 0)
  assert.equal(warning({ ...order, prices: prices(100, now - grace) }), undefined)
  assert.throws(() => settle(budget(), token, buy, prices(100, now - grace), now), /Refresh/)
  const more = settle(session, token, buy, prices(), now)
  assert.equal(portfolioInsight(analyze(more, prices()), known, true).context.topic, 'allocation')
  assert.ok(
    warning({ ...preview, session: more, prices: prices(85) }).details.some((v) =>
      v.includes('last two'),
    ),
  )
})

test('market warnings preserve other concerns, distinguish new pools and expire their labels', () => {
  const marks = prices()
  marks[SOL] = { ...marks[SOL], liquidity: 500, volume: 10, change: 26 }
  const result = warning({ ...preview, prices: marks, token: { ...token, newPoolSeenAt: now } })
  assert.equal(result.context.topic, 'liquidity')
  assert.equal(result.details.length, 3)
  assert.equal(
    warning({ ...preview, token: { ...token, newPoolSeenAt: now - 86_400_000 } }),
    undefined,
  )
})

test('each checkpoint requires both marks after its deadline and is never overwritten or backfilled', () => {
  const trades = bought().trades
  for (const { label, delay } of horizons) {
    const target = now + delay
    const data = prices(140, target, 0.98)
    const stale = { ...data, [USD]: { usd: 1, time: target - 1 } }
    assert.equal(markCheckpoints(trades, stale, target), trades)
    assert.equal(markCheckpoints(trades, {}, target), trades)
    assert.equal(markCheckpoints(trades, data, target - 1), trades)
    assert.equal(markCheckpoints(trades, prices(90, target + grace), target + grace), trades)
    const marked = markCheckpoints(trades, data, target + 1)
    assert.equal(marked[0].checkpoints[label].difference, 84)
    assert.equal(markCheckpoints(marked, prices(80, target + 2), target + 2), marked)
    assert.equal(trades[0].checkpoints, undefined)
  }
})

test('due closed mints are requested and observed without requiring the entire portfolio', () => {
  const at = now + 3600000
  const s = {
    ...budget(),
    holdings: { unpriced: 2 },
    trades: [{ ...buy, output: 'closed', filledAt: now }],
  }
  assert.equal(marketMints(s, undefined, [], [], at), 'closed,unpriced')
  const marked = observe(s, { [USD]: { usd: 1, time: at }, closed: { usd: 121, time: at } }, at)
  assert.equal(marked.trades[0].checkpoints['1h'].difference, 42)
  assert.equal(marketMints(marked, undefined, [], [], at), 'unpriced')
})

test('behavioural comparisons use only comparable recorded samples', () => {
  const trade = { ...buy, entry: { change: 21 }, checkpoints: { '24h': { difference: -10 } } }
  assert.equal(patternInsight(Array(4).fill(trade)), undefined)
  const sample = [...Array(4).fill(trade), { ...trade, checkpoints: undefined }]
  assert.doesNotMatch(patternInsight(sample).summary, /trailed/)
  const full = [...sample, { ...trade, checkpoints: { '24h': { difference: 10 } } }, buy]
  assert.match(patternInsight(full).summary, /4 of 5 buys.*trailed/)
})

const context = { topic: 'concentration', side: 'buy', reason: 'dip' }
const reflection = {
  explanation: 'A larger position has more influence on your practice balance.',
  question: 'How does this size fit your original idea?',
}
const response = JSON.stringify({ ...reflection, topic: context.topic })

test('only allowlisted categories cross the mentor boundary', () => {
  assert.equal(parseContext(context).reason, 'dip')
  for (const bad of [
    null,
    [],
    'prompt',
    { topic: 'constructor' },
    { topic: 'missing', reason: 'bad' },
    { ...context, side: 'swap' },
    { ...context, outcome: 'predict' },
    { ...context, note: 'private' },
    { ...context, address: 'private' },
    { ...context, amount: 400 },
    { ...context, provider: 'groq' },
    { ...context, model: 'gpt-6-luna' },
  ]) {
    assert.equal(parseContext(bad), undefined)
  }
})

test('model output must reference the same topic, with no figures, links or trade advice', () => {
  assert.deepEqual(readReflection(response, 'concentration'), reflection)
  assert.equal(readReflection(response, 'liquidity'), null)
  assert.equal(readReflection('invalid', context.topic), null)
  for (const explanation of [
    'You should buy now.',
    'It will go up.',
    'Your balance is up 12%.',
    'Go to https://example.com.',
  ]) {
    assert.equal(
      readReflection(
        JSON.stringify({ ...reflection, explanation, topic: context.topic }),
        context.topic,
      ),
      null,
    )
  }
})

test('server deduplicates requests and fails quietly on refusals, incomplete responses and outages', async (t) => {
  const env = { OPENAI_API_KEY: 'test' }
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls++
    assert.equal(url, 'https://api.openai.com/v1/responses')
    const body = JSON.parse(options.body)
    assert.equal(body.model, 'gpt-6-luna')
    assert.deepEqual(body.reasoning, { effort: 'none' })
    assert.equal(body.store, false)
    assert.equal(body.text.format.strict, true)
    const { topic } = JSON.parse(body.input)
    if (topic === 'impact') throw Error('unavailable')
    const content =
      topic === 'missing' ? { type: 'refusal' } : { type: 'output_text', text: response }
    return Response.json({
      status: topic === 'quote' ? 'incomplete' : 'completed',
      output: [{ type: 'message', content: [content] }],
    })
  })
  const results = await Promise.all([explain(context, env), explain(context, env)])
  assert.deepEqual(results, [reflection, reflection])
  assert.equal(calls, 1)
  for (const topic of ['missing', 'impact', 'quote'])
    assert.equal(await explain({ topic }, env), null)
})

test('missing, mismatched or unknown provider settings keep the mentor local', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.error())
  for (const env of [
    {},
    { AI_PROVIDER: 'openai', GROQ_API_KEY: 'unused' },
    { AI_PROVIDER: 'groq', OPENAI_API_KEY: 'unused' },
    { AI_PROVIDER: 'groq', GROQ_API_KEY: ' ' },
    { AI_PROVIDER: 'other', GROQ_API_KEY: 'unused', OPENAI_API_KEY: 'unused' },
  ])
    assert.equal(await explain(context, env), null)
  assert.equal(request.mock.callCount(), 0)
})

test('each provider uses its own key, wire format, default model and cache namespace', async (t) => {
  const calls = []
  const env = { OPENAI_API_KEY: 'openai-fixture', GROQ_API_KEY: 'groq-fixture' }
  const input = { ...context, reason: 'experiment' }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body)
    calls.push({ url, body, auth: options.headers.Authorization })
    if (body.messages) {
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: response } }] })
    }
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: response }] }],
    })
  })
  const groq = { ...env, AI_PROVIDER: 'groq', AI_MODEL: ' ' }
  const custom = { ...groq, AI_MODEL: 'openai/gpt-oss-20b' }
  const openai = { ...env, AI_PROVIDER: ' OPENAI ', AI_MODEL: 'gpt-5.4-mini' }
  for (const config of [groq, custom, custom, openai, env, groq]) {
    assert.deepEqual(await explain(input, config), reflection)
  }
  assert.equal(calls.length, 4)
  const [large, small, mini, luna] = calls
  assert.equal(large.url, 'https://api.groq.com/openai/v1/chat/completions')
  assert.equal(large.auth, 'Bearer groq-fixture')
  assert.equal(large.body.model, 'openai/gpt-oss-120b')
  assert.equal(large.body.reasoning_effort, 'low')
  assert.equal(large.body.response_format.type, 'json_schema')
  assert.equal(large.body.response_format.json_schema.strict, true)
  assert.deepEqual(large.body.response_format.json_schema.schema, luna.body.text.format.schema)
  assert.equal(large.body.messages[1].content, luna.body.input)
  assert.equal(small.body.model, 'openai/gpt-oss-20b')
  assert.equal(mini.url, 'https://api.openai.com/v1/responses')
  assert.equal(mini.auth, 'Bearer openai-fixture')
  assert.equal(mini.body.model, 'gpt-5.4-mini')
  assert.equal(mini.body.reasoning, undefined)
  assert.equal(luna.body.model, 'gpt-6-luna')
  // Even identical model strings must not share replies across providers.
  await explain(input, { ...groq, AI_MODEL: 'gpt-6-luna' })
  assert.equal(calls.length, 5)
})

test('Groq refusals, truncated replies and invalid explanations fall back locally', async (t) => {
  const replies = [
    { finish_reason: 'length', message: { content: response } },
    { finish_reason: 'stop', message: { refusal: 'declined', content: response } },
    { finish_reason: 'stop', message: { content: 'unstructured' } },
    {
      finish_reason: 'stop',
      message: { content: JSON.stringify({ ...reflection, topic: 'sale' }) },
    },
  ]
  const request = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [replies.shift()] }),
  )
  for (const reason of ['dip', 'hold', 'momentum', 'explore']) {
    const env = { AI_PROVIDER: 'groq', GROQ_API_KEY: 'fixture', OPENAI_API_KEY: 'unused' }
    assert.equal(await explain({ ...context, reason }, env), null)
  }
  assert.equal(request.mock.callCount(), 4)
})

test('intent patterns use paired evidence locally, keeping notes and counts out of requests', () => {
  const entry = {
    ...buy,
    intent: { reason: 'dip', note: 'private' },
    checkpoints: { '1h': { difference: 1 }, '24h': { difference: -1 } },
  }
  const result = patternInsight([...Array(5).fill(entry), { ...entry, checkpoints: undefined }])
  assert.match(result.summary, /5 of 5 buys tagged “Buying a dip” trailed USDC after 24 hours/)
  assert.match(result.details.join(' '), /5 of 6.*ahead after 1 hour but behind/)
  assert.deepEqual(result.context, {
    topic: 'pattern',
    reason: 'dip',
    side: 'buy',
    outcome: 'behind',
  })
  assert.deepEqual(parseContext(result.context), result.context)
  assert.doesNotMatch(JSON.stringify(result), /private/)
})

test('sales and buys, times and ties remain separate', () => {
  const marked = { ...buy, checkpoints: { '7d': { difference: 1 } } }
  const sale = { ...marked, input: buy.output, output: buy.input, intent: { reason: 'reduce' } }
  const four = Array(4).fill(sale)
  assert.equal(
    patternInsight([...four, marked, { ...sale, checkpoints: { '1h': { difference: 1 } } }]),
    undefined,
  )
  const result = patternInsight([...four, sale])
  assert.match(result.summary, /5 of 5 sales.*ahead of the tokens you sold after 7 days/)
  assert.equal(result.context.side, 'sell')
  assert.equal(
    patternInsight([
      ...four,
      ...Array(2).fill({ ...sale, checkpoints: { '7d': { difference: 0 } } }),
    ]),
    undefined,
  )
})

test('wallet insights describe observed holdings without guessing why balances differ', () => {
  const more = walletInsight({ [SOL]: 2 }, { [SOL]: 1, [USD]: 900 }, prices(), known)
  assert.equal(more.summary, 'You hold more SOL in practice than in your wallet.')
  assert.deepEqual(more.context, { topic: 'exposure' })
  assert.match(walletInsight({}, { [SOL]: 1 }, prices(), known).summary, /less SOL/)
  assert.equal(walletInsight({ [USD]: 50 }, {}, prices(), known), undefined)
  assert.equal(walletInsight({ [SOL]: 1 }, { [SOL]: 1 }, prices(), known), undefined)
})

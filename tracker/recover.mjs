// Emits only SQL for review. Does not connect to D1 or change production.
import { core } from '../lib/tokens.ts'
import { recoverySQL } from './recovery.ts'

const token = core.find((t) => t.symbol === process.argv[2])
const key = process.env.COINGECKO_API_KEY
if (!token?.id || !key || process.env.COINGECKO_PLAN === 'demo')
  throw Error('Provide a core token symbol and a paid CoinGecko configuration')
const res = await fetch(
  'https://pro-api.coingecko.com/api/v3/coins/' + token.id + '/market_chart?vs_currency=usd&days=1',
  { headers: { 'x-cg-pro-api-key': key }, redirect: 'error', signal: AbortSignal.timeout(10000) },
)
if (!res.ok) throw Error('Historical price request failed with HTTP ' + res.status)
console.log(recoverySQL(token.symbol, (await res.json()).prices))

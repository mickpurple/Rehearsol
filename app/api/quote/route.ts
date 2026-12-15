import { error, jsonBody, read, valid } from '@/lib/providers'
import { USD, type Quote } from '@/lib/tokens'
export async function POST(req: Request) {
  const body = await jsonBody(req, 1024)
  if (body instanceof Response) return body
  try {
    const { mint, side, amount, decimals } = body
    if (
      typeof mint !== 'string' ||
      typeof side !== 'string' ||
      typeof decimals !== 'number' ||
      !valid(mint) ||
      mint === USD ||
      !['buy', 'sell'].includes(side) ||
      !Number.isInteger(decimals) ||
      decimals < 0 ||
      decimals > 18 ||
      typeof amount !== 'number' ||
      !(amount > 0)
    )
      return error('Invalid quote request.', 400)
    const buy = side === 'buy',
      input = buy ? USD : mint,
      output = buy ? mint : USD
    const scale = 10 ** (buy ? 6 : decimals)
    const units = Math.floor(amount * scale + 1e-7)
    if (!Number.isSafeInteger(units) || units < 1)
      return error('Enter a different amount for this token.', 400)
    const key = process.env.JUPITER_API_KEY
    const data = await read(
      'jupiter',
      'https://api.jup.ag/swap/v2/order?' +
        new URLSearchParams({ inputMint: input, outputMint: output, amount: String(units) }),
      { headers: key ? { 'x-api-key': key } : {} },
      7000,
    )
    const received = Number(data.outAmount) / 10 ** (buy ? decimals : 6)
    if (
      data.inputMint !== input ||
      data.outputMint !== output ||
      Number(data.inAmount) !== units ||
      !Number.isFinite(received) ||
      received <= 0
    )
      throw Error()
    return Response.json(
      {
        input,
        output,
        amount: units / scale,
        received,
        time: Date.now(),
      } satisfies Quote,
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (cause) {
    return error(
      'No live Jupiter quote available. Try another amount or retry shortly.',
      503,
      cause,
    )
  }
}

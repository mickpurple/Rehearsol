// Some mints have a live Jupiter quote but no CoinGecko pool. Keep these
// separate from checkpoint prices and verify the source block's time.
export async function alternateMarks(
  missing: string[],
  slot: number,
  report: (mint: string, status: string) => void = () => {},
  rpc = 'https://solana-rpc.publicnode.com',
) {
  if (!missing.length) return []
  // Rotate when many coins are unavailable. Bound RPC traffic per run.
  const offset = (Math.floor(slot / 240000) * 5) % missing.length
  const batch = [...missing.slice(offset), ...missing.slice(0, offset)].slice(0, 5)
  const signal = AbortSignal.timeout(6000)
  const res = await fetch('https://api.jup.ag/price/v3?ids=' + batch.join(','), {
    signal,
    redirect: 'manual',
  })
  if (!res.ok) {
    for (const mint of batch) report(mint, 'Jupiter HTTP ' + res.status)
    return []
  }
  const quotes = (await res.json()) as Record<string, { usdPrice: number; blockId: number }>
  const marks = []
  for (const mint of batch) {
    const quote = quotes[mint]
    if (
      !Number.isFinite(quote?.usdPrice) ||
      quote.usdPrice <= 0 ||
      !Number.isSafeInteger(quote.blockId) ||
      quote.blockId <= 0
    ) {
      report(mint, 'No Jupiter quote')
      continue
    }
    try {
      const time = await fetch(rpc, {
        method: 'POST',
        redirect: 'manual',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getBlockTime',
          params: [quote.blockId],
        }),
      })
      if (!time.ok) {
        report(mint, 'Solana HTTP ' + time.status)
        continue
      }
      const { result } = (await time.json()) as { result?: number }
      if (typeof result !== 'number' || !Number.isSafeInteger(result)) {
        report(mint, 'Block time unavailable')
        continue
      }
      const sampled = result * 1000
      const age = Date.now() - sampled
      report(mint, 'Quote age in seconds ' + Math.floor(age / 1000))
      if (age >= 0 && age < 300000) marks.push({ mint, sampled, usd: quote.usdPrice })
    } catch {
      report(mint, 'Block time request failed')
    }
  }
  return marks
}

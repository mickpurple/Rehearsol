// Read prices with GET and send wallet and quote details in a POST body.
export async function request<T>(url: string, payload?: object, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    cache: 'no-store',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(18000)])
      : AbortSignal.timeout(18000),
    ...(payload
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      : {}),
  })
  const json = await res.json()
  if (!res.ok) throw Error(json.error || 'Unable to refresh. Try again.')
  return json
}
export const errText = (err: unknown) =>
  err instanceof Error && !/fetch|aborted|Unexpected|timeout/i.test(err.message)
    ? err.message
    : 'Could not connect. Try again shortly.'

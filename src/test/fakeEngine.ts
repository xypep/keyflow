import { vi } from 'vitest'

type Handler = (event: string, data: unknown) => void

/** Stands in for `window.keyflow`, records calls and sends events. */
export function installFakeEngine(
  answer: (method: string, params: Record<string, unknown>) => unknown = () => ({ success: true }),
) {
  const handlers = new Set<Handler>()
  const calls: { method: string; params: Record<string, unknown> }[] = []
  const engine = {
    call: vi.fn(async (method: string, params: Record<string, unknown> = {}) => {
      calls.push({ method, params })
      return answer(method, params)
    }),
    onEvent: (handler: Handler) => {
      handlers.add(handler)
      return () => { handlers.delete(handler) }
    },
    getStatus: async () => ({ running: true }),
  }
  window.keyflow = { engine } as unknown as typeof window.keyflow
  return {
    calls,
    handlers,
    emit: (event: string, data: unknown) => [...handlers].forEach((h) => h(event, data)),
    callsOf: (method: string) => calls.filter((c) => c.method === method).map((c) => c.params),
  }
}

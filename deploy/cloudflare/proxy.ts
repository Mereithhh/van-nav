interface Secrets {
  VAN_NAV_DB_DSN: string
  VAN_NAV_ADMIN_PASSWORD: string
}

export function unavailable() {
  return new Response('Van Nav is unavailable. Check container logs and secrets.', {
    status: 503,
    headers: { 'Retry-After': '5', 'Cache-Control': 'no-store' },
  })
}

// Readiness is local to the current container lifetime. Do not probe the
// database again for every asset request once the server is accepting traffic.
const readyGuests = new WeakSet<Container>()

export async function forward(container: Container, secrets: Secrets, request: Request) {
  const { VAN_NAV_DB_DSN, VAN_NAV_ADMIN_PASSWORD } = secrets
  if (!VAN_NAV_DB_DSN?.trim() || !VAN_NAV_ADMIN_PASSWORD?.trim()) return unavailable()
  if (!container.running) {
    readyGuests.delete(container)
    container.start({
      image: container.images.base,
      instance: 'lite',
      enableInternet: true,
      env: { VAN_NAV_CLOUD: 'cloudflare', VAN_NAV_DB_DSN, VAN_NAV_ADMIN_PASSWORD },
    })
  }
  await container.setInactivityTimeout(600_000)
  const port = container.getTcpPort(6412)
  if (readyGuests.has(container)) return dispatch(container, port, request)
  // Probe only /healthz. Replaying a user request could duplicate a write.
  const deadline = Date.now() + 45_000
  for (let delay = 100; Date.now() < deadline; delay = Math.min(delay * 2, 1500)) {
    let ready = false
    try {
      const probe = await port.fetch('http://localhost/healthz', { signal: AbortSignal.timeout(2500) })
      await probe.body?.cancel()
      ready = probe.ok
    } catch {
      // The guest may still be starting or running database migrations.
    }
    if (ready) {
      readyGuests.add(container)
      return dispatch(container, port, request)
    }
    if (!container.running || request.signal.aborted) return unavailable()
    await new Promise(resolve => setTimeout(resolve, delay))
  }
  return unavailable()
}

async function dispatch(container: Container, port: Fetcher, request: Request) {
  try {
    return await port.fetch(request)
  } catch (error) {
    readyGuests.delete(container)
    throw error
  }
}

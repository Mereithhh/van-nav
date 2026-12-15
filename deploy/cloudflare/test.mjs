import test from 'node:test'
import assert from 'node:assert/strict'
import { forward } from './proxy.ts'

const secrets = { VAN_NAV_DB_DSN: 'test', VAN_NAV_ADMIN_PASSWORD: 'test-password', extra: 'ignored' }

test('missing secrets fail closed without starting a guest', async () => {
  assert.equal((await forward({}, {}, new Request('https://example.org'))).status, 503)
})

test('cold boot retries only the probe and never replays a failed POST', async () => {
  const req = new Request('https://nav.example/mcp?a=b', { method: 'POST', body: 'payload' })
  let probes = 0, writes = 0
  const container = {
    images: { base: 'test-image' },
    start({ env, enableInternet, image }) {
      assert.equal(image, 'test-image')
      assert.equal(enableInternet, true)
      assert.deepEqual(Object.keys(env).sort(), ['VAN_NAV_ADMIN_PASSWORD','VAN_NAV_CLOUD','VAN_NAV_DB_DSN'])
      this.running = true
    },
    setInactivityTimeout(ms) { assert.equal(ms, 600000) },
    getTcpPort(port) {
      assert.equal(port, 6412)
      return { async fetch(request) {
        if (request === 'http://localhost/healthz') {
          if (++probes === 1) throw new Error('warming')
          return new Response('ok')
        }
        writes++
        assert.equal(request, req)
        assert.equal(await request.text(), 'payload')
        throw new Error('lost connection')
      }}
    },
  }
  await assert.rejects(forward(container, secrets, req), /lost connection/)
  assert.equal(probes, 2)
  assert.equal(writes, 1)
})

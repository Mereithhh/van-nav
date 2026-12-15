import { DurableObject } from 'cloudflare:workers'
import { forward, unavailable } from './proxy'

interface Env {
  NAV: DurableObjectNamespace<VanNav>
  VAN_NAV_DB_DSN: string
  VAN_NAV_ADMIN_PASSWORD: string
}

export class VanNav extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    if (!this.ctx.container) return unavailable()
    return forward(this.ctx.container, this.env, request)
  }
}

export default {
  async fetch(request, env) {
    try {
      return await env.NAV.getByName('default').fetch(request)
    } catch {
      return unavailable()
    }
  },
} satisfies ExportedHandler<Env>

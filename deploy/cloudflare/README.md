# Van Nav on Cloudflare

Use Workers Paid with Containers enabled. Add `VAN_NAV_DB_DSN` and `VAN_NAV_ADMIN_PASSWORD` as Worker secrets. For local CLI deployment use Node 24, Docker, `npm ci`, `npx wrangler secret put VAN_NAV_DB_DSN`, `npx wrangler secret put VAN_NAV_ADMIN_PASSWORD` and `npm run deploy`. Keep the production database separate from previews.

[Setup, MySQL requirements and upgrades](https://github.com/Mereithhh/van-nav/blob/master/docs/quick-deploy.md)

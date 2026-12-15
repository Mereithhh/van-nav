// A paired API token never belongs in a browser URL. The site checks its own
// login session, then redirects to the configured admin path.
export function adminURL(base: string, path?: string) {
  return base + (path && /^\/[a-z0-9][a-z0-9_-]{1,63}$/i.test(path) ? path + '/tools' : '/login');
}

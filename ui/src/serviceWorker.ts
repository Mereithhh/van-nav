// Unregister any legacy CRA Workbox service worker so upgraded v2 clients
// never stay stuck on stale cached HTML or /api/ responses.
export function unregister() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        for (const registration of registrations) {
          registration.unregister();
        }
      })
      .catch(() => {});
  }
}

export function register() {
  unregister();
}

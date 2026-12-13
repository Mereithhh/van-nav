import { createVanNavClient } from '@van-nav/contracts';

const TOKEN_KEY = '_token';
const ADMIN_PATH_KEY = '_vn_admin_path';

export function getAuthToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function isAuthenticated(): boolean {
  return Boolean(getAuthToken());
}

export function getCachedAdminPath(): string {
  try {
    return window.localStorage.getItem(ADMIN_PATH_KEY) || '/admin';
  } catch {
    return '/admin';
  }
}

export function setCachedAdminPath(adminPath?: string) {
  if (!adminPath) return;
  try {
    window.localStorage.setItem(ADMIN_PATH_KEY, adminPath);
  } catch {
    // ignore
  }
}

export const api = createVanNavClient({
  baseUrl: '',
  getToken: getAuthToken,
  onUnauthorized: () => {
    setAuthToken(null);
  },
});

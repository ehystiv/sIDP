import { reactive } from 'vue';
import api from '../api/client';
import { decodeJwtPayload } from '../lib/jwt';
import type { Tokens } from '../types';

// Only the short-lived access token lives in localStorage (shared by all
// tabs). The refresh token stays in an httpOnly cookie that page scripts,
// and so an XSS payload, cannot read; the browser sends it to /api/auth only.
const STORAGE_KEY = 'sidp.accessToken';
// Before the cookie, both tokens were stored here: remove the old refresh token.
localStorage.removeItem('sidp.tokens');

interface AuthState {
  accessToken: string | null;
  userId: string | null;
  username: string | null;
}

function buildState(accessToken: string | null): AuthState {
  const payload = accessToken ? decodeJwtPayload(accessToken) : null;
  return {
    accessToken,
    userId: payload?.sub ?? null,
    username: payload?.username ?? null,
  };
}

export function loadAccessToken(): string | null {
  return localStorage.getItem(STORAGE_KEY);
}

export const authState = reactive<AuthState>(buildState(loadAccessToken()));

// Keep every open tab on the same access token: when one tab refreshes, the
// others pick it up.
window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY) {
    Object.assign(authState, buildState(loadAccessToken()));
  }
});

export function setTokens(tokens: Pick<Tokens, 'accessToken'>) {
  localStorage.setItem(STORAGE_KEY, tokens.accessToken);
  Object.assign(authState, buildState(tokens.accessToken));
}

export function clearTokens() {
  localStorage.removeItem(STORAGE_KEY);
  Object.assign(authState, buildState(null));
}

export async function login(username: string, password: string) {
  const { data } = await api.post<Tokens>('/auth/signin', { username, password });
  setTokens(data);
}

export async function logout() {
  try {
    await api.post('/auth/logout');
  } finally {
    clearTokens();
  }
}

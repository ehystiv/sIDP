import axios, { type InternalAxiosRequestConfig } from 'axios';
import { authState, clearTokens, loadAccessToken, setTokens } from '../stores/auth';
import type { Tokens } from '../types';

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retried?: boolean;
}

const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use((config) => {
  if (authState.accessToken) {
    config.headers.Authorization = `Bearer ${authState.accessToken}`;
  }
  return config;
});

let refreshPromise: Promise<string> | null = null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Gets a new access token. The refresh token is the httpOnly cookie, which the
 * browser attaches by itself. Returns the new access token.
 */
function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    const previous = authState.accessToken;
    refreshPromise = axios
      .get<Tokens>('/api/auth/refresh')
      .then(({ data }) => {
        setTokens(data);
        return data.accessToken;
      })
      .catch(async (error) => {
        // Another tab may have rotated the cookie at the same moment: the
        // backend then refuses this request, and that tab stores the new
        // access token. Give it a moment and use it.
        await sleep(500);
        const stored = loadAccessToken();
        if (stored && stored !== previous) {
          setTokens({ accessToken: stored });
          return stored;
        }
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config as RetryableRequestConfig | undefined;

    if (
      error.response?.status === 401 &&
      authState.accessToken &&
      config &&
      !config._retried &&
      config.url !== '/auth/signin'
    ) {
      config._retried = true;
      try {
        const accessToken = await refreshAccessToken();
        config.headers.Authorization = `Bearer ${accessToken}`;
        return api(config);
      } catch {
        clearTokens();
        return Promise.reject(error);
      }
    }

    if (error.response?.status === 401) {
      clearTokens();
    }
    return Promise.reject(error);
  },
);

export default api;

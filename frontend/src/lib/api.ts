import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

export function normalizeApiBaseUrl(raw?: string, isProd = import.meta.env.PROD): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || trimmed === 'undefined') {
    return isProd
      ? 'https://agenticfoundry-backend.onrender.com/api'
      : 'http://localhost:8000/api';
  }
  let withProtocol =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;

  if (withProtocol.startsWith('http://') && withProtocol.includes('.onrender.com')) {
    withProtocol = `https://${withProtocol.slice('http://'.length)}`;
  }

  const noTrailing = withProtocol.replace(/\/+$/, '');
  if (noTrailing.endsWith('/api')) {
    return noTrailing;
  }
  return `${noTrailing}/api`;
}

export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
  withCredentials: false,
});

api.interceptors.request.use((config) => {
  const role = localStorage.getItem('af_role_view') || 'Admin';
  config.headers['X-Act-As-User'] = role;
  return config;
});

const RETRY_DELAYS_MS = [2000, 4000];

api.interceptors.response.use(
  (res) => res,
  async (err: AxiosError) => {
    const config = err.config as (InternalAxiosRequestConfig & { __retryCount?: number }) | undefined;
    const status = err.response?.status;
    const isTransient =
      !err.response ||
      err.code === 'ERR_NETWORK' ||
      status === 502 ||
      status === 503 ||
      status === 504;

    if (config && isTransient) {
      const count = config.__retryCount ?? 0;
      if (count < RETRY_DELAYS_MS.length) {
        config.__retryCount = count + 1;
        await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[count]));
        return api.request(config);
      }
    }

    return Promise.reject(err);
  }
);

export function formatApiError(err: any, fallback = 'Request failed. Please try again.'): string {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  const status = err?.response?.status;
  if (status === 401) return 'Authentication required. Please sign in or check permissions.';
  if (status === 403) return 'Permission denied for this operation.';
  if (status && status >= 500) return `Server processing error (HTTP ${status}). Your file is safe — please retry.`;
  if (err?.code === 'ECONNABORTED') return 'Request timed out while waiting for the server. Please retry.';
  if (!err?.response || err?.code === 'ERR_NETWORK' || err?.message === 'Network Error') {
    return 'Unable to reach the backend server (it may be waking up on Render or offline). Please wait a few seconds and retry.';
  }
  return err?.message || fallback;
}

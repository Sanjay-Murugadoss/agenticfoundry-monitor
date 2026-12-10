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
  const token = localStorage.getItem('af_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const RETRY_DELAYS_MS = [2500, 5000];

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

    if (status === 401 && !window.location.pathname.startsWith('/login')) {
      localStorage.removeItem('af_token');
      localStorage.removeItem('af_user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

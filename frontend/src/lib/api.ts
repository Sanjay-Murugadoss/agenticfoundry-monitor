import axios from 'axios';

export function normalizeApiBaseUrl(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return 'http://localhost:8000/api';
  }
  const withProtocol =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;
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
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('af_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err?.response?.status === 401 && !window.location.pathname.startsWith('/login')) {
      localStorage.removeItem('af_token');
      localStorage.removeItem('af_user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

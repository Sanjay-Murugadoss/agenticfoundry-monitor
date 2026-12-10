import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { API_BASE_URL } from './api';

export function useSseTelemetry(enabled: boolean) {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const token = localStorage.getItem('af_token');
    if (!token) return;

    const url = `${API_BASE_URL}/stream/events?token=${encodeURIComponent(token)}`;
    const es = new EventSource(url);

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data);
        if (parsed?.type === 'sync_completed' || parsed?.type === 'execution_finished' || parsed?.type === 'alert_created') {
          qc.invalidateQueries();
        }
      } catch {
        // ignore heartbeat
      }
    };

    return () => {
      es.close();
      setConnected(false);
    };
  }, [enabled, qc]);

  return { connected };
}

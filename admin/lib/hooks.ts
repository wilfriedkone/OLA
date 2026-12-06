'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, ApiError } from './api';

/** Charge une ressource ; se recharge quand la clé change. */
export function useApi<T>(path: string | null, query?: Record<string, string | number | undefined>) {
  const key = path ? `${path}?${JSON.stringify(query ?? {})}` : null;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .get<T>(path, query)
      .then((d) => !cancelled && setData(d))
      .catch((e: unknown) => !cancelled && setError(e instanceof ApiError ? e.message : 'Erreur inattendue.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, loading, reload, setData };
}

export interface Me {
  user: { id: string; firstName: string; lastName: string; role: string; station: { id: string; name: string } | null; organization: { id: string; name: string } | null };
  stations: { id: string; name: string }[];
}

export const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext);

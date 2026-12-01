'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

export type Session =
  | { status: 'loading' | 'anonymous' | 'unavailable' }
  | { status: 'signed-in'; csrf: string; capabilities: string[] };

const SessionContext = createContext<Session>({ status: 'loading' });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: 'loading' });

  useEffect(() => {
    const abort = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/v1/auth/session', { cache: 'no-store', signal: abort.signal });
        let next: Session = { status: response.status === 401 ? 'anonymous' : 'unavailable' };
        if (response.ok) {
          const body = await response.json();
          if (body.authenticated === true && typeof body.csrfToken === 'string') {
            next = {
              status: 'signed-in',
              csrf: body.csrfToken,
              capabilities: Array.isArray(body.capabilities)
                ? body.capabilities.filter((value: unknown): value is string => typeof value === 'string')
                : [],
            };
          }
        }
        if (!abort.signal.aborted) setSession(next);
      } catch {
        if (!abort.signal.aborted) setSession({ status: 'unavailable' });
      }
    })();
    return () => abort.abort();
  }, []);

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}

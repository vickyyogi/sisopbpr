'use client';

import { useEffect, useState } from 'react';

type SessionState =
  | { status: 'loading' | 'anonymous' | 'unavailable' }
  | { status: 'signed-in'; csrf: string };

export function SessionControls() {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [loginFailed, setLoginFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    const callbackFailed = new URLSearchParams(window.location.search).get('auth') === 'failed';
    async function readSession() {
      try {
        const response = await fetch('/api/v1/auth/session', { signal: abort.signal, cache: 'no-store' });
        let next: SessionState = { status: response.status === 401 ? 'anonymous' : 'unavailable' };
        if (response.ok) {
          const body = await response.json();
          if (body.authenticated === true && typeof body.csrfToken === 'string') {
            next = { status: 'signed-in', csrf: body.csrfToken };
          }
        }
        if (!abort.signal.aborted) {
          setState(next);
          setLoginFailed(callbackFailed);
        }
      } catch {
        if (!abort.signal.aborted) setState({ status: 'unavailable' });
      }
    }
    void readSession();
    return () => abort.abort();
  }, []);

  async function logout(csrf: string) {
    setLeaving(true);
    setLogoutFailed(false);
    try {
      const response = await fetch('/api/v1/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrf } });
      if (response.status === 401) {
        setState({ status: 'anonymous' });
        return;
      }
      if (!response.ok) throw new Error();
      const body = await response.json();
      window.location.assign(typeof body.logoutUrl === 'string' ? body.logoutUrl : '/');
    } catch {
      setLogoutFailed(true);
    } finally {
      setLeaving(false);
    }
  }

  return (
    <section className="session-controls" aria-label="Sesi">
      {state.status === 'loading' && <p role="status">Memeriksa sesi…</p>}
      {state.status === 'unavailable' && <p role="status">Layanan masuk belum tersedia.</p>}
      {state.status === 'anonymous' && (
        <>
          {loginFailed && <p role="alert">Masuk gagal. Silakan coba lagi.</p>}
          <a className="session-action" href="/api/v1/auth/login">Masuk</a>
        </>
      )}
      {state.status === 'signed-in' && (
        <>
          <p role="status">Sesi aktif</p>
          <button className="session-action" type="button" disabled={leaving} onClick={() => void logout(state.csrf)}>
            {leaving ? 'Mengakhiri sesi…' : 'Keluar'}
          </button>
          {logoutFailed && <p role="alert">Sesi belum dapat diakhiri. Silakan coba lagi.</p>}
        </>
      )}
    </section>
  );
}

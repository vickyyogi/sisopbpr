'use client';

import { useState } from 'react';
import { useSession } from './session';

export function SessionControls() {
  const session = useSession();
  const [loginFailed] = useState(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('auth') === 'failed',
  );
  const [leaving, setLeaving] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);

  async function logout(csrf: string) {
    setLeaving(true);
    setLogoutFailed(false);
    try {
      const response = await fetch('/api/v1/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrf } });
      if (response.status === 401) {
        window.location.reload();
        return;
      }
      if (!response.ok) throw new Error('Logout failed');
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
      {session.status === 'loading' && <p role="status">Memeriksa sesi…</p>}
      {session.status === 'unavailable' && <p role="status">Layanan masuk belum tersedia.</p>}
      {session.status === 'anonymous' && (
        <>
          {loginFailed && <p role="alert">Masuk gagal. Silakan coba lagi.</p>}
          <a className="session-action" href="/api/v1/auth/login">
            Masuk
          </a>
        </>
      )}
      {session.status === 'signed-in' && (
        <>
          <p role="status">Sesi aktif</p>
          <button className="session-action" type="button" disabled={leaving} onClick={() => void logout(session.csrf)}>
            {leaving ? 'Mengakhiri sesi…' : 'Keluar'}
          </button>
          {logoutFailed && <p role="alert">Sesi belum dapat diakhiri. Silakan coba lagi.</p>}
        </>
      )}
    </section>
  );
}

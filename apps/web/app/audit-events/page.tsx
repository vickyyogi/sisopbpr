'use client';

import { useApi } from '../use-api';

type AuditEvents = {
  items: {
    correlationId: string;
    actorSubject: string | null;
    action: string;
    entityType: string;
    entityId: string | null;
    organizationUnitId: string | null;
    outcome: 'SUCCESS' | 'DENIED';
    createdAt: string;
  }[];
};

const formatTime = (value: string) => new Date(value).toLocaleString('id-ID');

export default function AuditEventsPage() {
  const { state, reload } = useApi<AuditEvents>('/api/v1/audit/events');

  return (
    <section aria-labelledby="judul-audit">
      <h1 id="judul-audit">Audit</h1>
      <p>Jejak audit terbaru pada cakupan unit Anda.</p>

      {state.status === 'loading' && <p className="state" role="status">Memuat audit…</p>}

      {state.status === 'denied' && (
        <p className="state state--denied" role="alert">
          Sesi berakhir. <a href="/api/v1/auth/login">Masuk kembali</a> untuk melanjutkan.
        </p>
      )}

      {state.status === 'forbidden' && (
        <p className="state state--forbidden" role="alert">
          Akses audit ditolak. Permission <code>audit:events:read</code> diperlukan.
          {state.correlationId && (
            <span className="state-detail">
              Correlation ID: <code>{state.correlationId}</code>
            </span>
          )}
        </p>
      )}

      {state.status === 'error' && (
        <div className="state state--error" role="alert">
          <p>Audit belum dapat dimuat.</p>
          <div className="toolbar">
            <button type="button" onClick={reload}>Coba lagi</button>
          </div>
        </div>
      )}

      {state.status === 'ready' && state.data.items.length === 0 && (
        <p className="state state--empty" role="status">Belum ada event audit pada cakupan Anda.</p>
      )}

      {state.status === 'ready' && state.data.items.length > 0 && (
        <div className="table-scroll">
          <table>
            <caption>{state.data.items.length} event audit terbaru</caption>
            <thead>
              <tr>
                <th scope="col">Waktu</th>
                <th scope="col">Aksi</th>
                <th scope="col">Hasil</th>
                <th scope="col">Unit</th>
                <th scope="col">Correlation ID</th>
              </tr>
            </thead>
            <tbody>
              {state.data.items.map((item) => (
                <tr key={item.correlationId + item.createdAt + item.action}>
                  <td>{formatTime(item.createdAt)}</td>
                  <td>{item.action}</td>
                  <td>
                    <span className={item.outcome === 'SUCCESS' ? 'badge badge--success' : 'badge badge--denied'}>
                      {item.outcome === 'SUCCESS' ? 'Berhasil' : 'Ditolak'}
                    </span>
                  </td>
                  <td>{item.organizationUnitId ?? 'Sistem'}</td>
                  <td><code>{item.correlationId}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

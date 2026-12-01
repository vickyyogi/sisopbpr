'use client';

import { useApi } from '../use-api';

type Records = {
  items: { id: string; referenceCode: string; title: string; unitCode: string }[];
  total: number;
  scopeUnits: string[];
};

export default function FoundationRecordsPage() {
  const { state, reload } = useApi<Records>('/api/v1/foundation/records');

  return (
    <section aria-labelledby="judul-data">
      <h1 id="judul-data">Data Sintetis</h1>
      <p>Data uji sintetis sesuai cakupan unit Anda.</p>

      {state.status === 'loading' && <p className="state" role="status">Memuat data…</p>}

      {state.status === 'denied' && (
        <p className="state state--denied" role="alert">
          Sesi berakhir. <a href="/api/v1/auth/login">Masuk kembali</a> untuk melanjutkan.
        </p>
      )}

      {state.status === 'forbidden' && (
        <p className="state state--forbidden" role="alert">
          Akses ditolak untuk cakupan Anda.
          {state.correlationId && (
            <span className="state-detail">
              Correlation ID: <code>{state.correlationId}</code>
            </span>
          )}
        </p>
      )}

      {state.status === 'error' && (
        <div className="state state--error" role="alert">
          <p>Data belum dapat dimuat.</p>
          <div className="toolbar">
            <button type="button" onClick={reload}>Coba lagi</button>
          </div>
        </div>
      )}

      {state.status === 'ready' && state.data.items.length === 0 && (
        <p className="state state--empty" role="status">Belum ada data pada cakupan Anda.</p>
      )}

      {state.status === 'ready' && state.data.items.length > 0 && (
        <div className="table-scroll">
          <table>
            <caption>
              {state.data.total} record pada unit {state.data.scopeUnits.join(', ')}
            </caption>
            <thead>
              <tr>
                <th scope="col">Kode Referensi</th>
                <th scope="col">Judul</th>
                <th scope="col">Unit</th>
              </tr>
            </thead>
            <tbody>
              {state.data.items.map((item) => (
                <tr key={item.id}>
                  <td>{item.referenceCode}</td>
                  <td>{item.title}</td>
                  <td>{item.unitCode}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

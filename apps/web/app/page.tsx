'use client';

import { useSession } from './session';

export default function Home() {
  const session = useSession();
  const capabilities = session.status === 'signed-in' ? session.capabilities : [];

  return (
    <>
      <h1>BPR-IMS</h1>
      <p>BPR Integrated Management System</p>
      {session.status === 'signed-in' && (
        <p className="state" role="status">
          {capabilities.length > 0
            ? `Akses aktif: ${capabilities.length} permission. Navigasi menyesuaikan peran dan cakupan Anda.`
            : 'Sesi aktif tanpa permission resource. Hubungi pemilik akses bila Anda memerlukan akses.'}
        </p>
      )}
    </>
  );
}

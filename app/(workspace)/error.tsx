'use client';

import Link from 'next/link';

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return <main className="invoice-workspace">
    <section className="invoice-section workspace-state" role="alert">
      <h1 className="workspace-state-title">Halaman belum bisa dibuka</h1>
      <p>Coba muat lagi. Jika masih bermasalah, kembali ke daftar invoice atau buka Bantuan.</p>
      <div className="document-actions">
        <button className="invoice-button primary" type="button" onClick={reset}>Coba lagi</button>
        <Link className="invoice-button" href="/ruang-kerja">Daftar invoice</Link>
        <Link className="invoice-button subtle" href="/bantuan">Bantuan</Link>
      </div>
    </section>
  </main>;
}

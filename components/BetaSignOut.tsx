'use client';

import { useInvoiceWorkspace } from './WorkspaceBoundary';

export default function BetaSignOut() {
  const { id } = useInvoiceWorkspace();
  if (!id || id === 'local') return null;
  return <form action="/api/session/logout" method="post"><button type="submit" className="invoice-button subtle">Keluar / ganti akun</button></form>;
}

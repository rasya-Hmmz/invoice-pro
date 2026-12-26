'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { browserWorkspace } from '@/lib/browser-workspace';
import { expectedWorkspaceHeader, workspaceChangedHeader } from '@/lib/workspace-headers';
import { watchWorkspaceSession } from '@/lib/workspace-session';

const Workspace = createContext({ id: '', request: globalThis.fetch, accountProfiles: false });
export const useInvoiceWorkspace = () => useContext(Workspace);

export default function WorkspaceBoundary({ id, accountProfiles, children }: { id: string; accountProfiles: boolean; children: ReactNode }) {
  const [stale, setStale] = useState(false);
  const request = useCallback<typeof fetch>(async (url, init) => {
    if (!id || (id !== 'local' && browserWorkspace() !== id)) {
      setStale(true);
      throw new Error('Akun berubah. Buka ulang ruang kerja.');
    }
    const headers = new Headers(init?.headers);
    if (id !== 'local') headers.set(expectedWorkspaceHeader, id);
    const response = await fetch(url, { ...init, headers });
    if (id !== 'local' && ([401, 403].includes(response.status) || (response.status === 409 && response.headers.get(workspaceChangedHeader) === '1'))) setStale(true);
    return response;
  }, [id]);

  useEffect(() => {
    if (stale) return;
    return watchWorkspaceSession(id, () => setStale(true));
  }, [id, stale]);

  if (stale) return <main className="invoice-workspace"><section className="invoice-section workspace-state" role="alert"><h1 className="workspace-state-title">Ruang kerja dikunci</h1><p>Sesi berakhir atau akun berubah. Buka ulang ruang kerja untuk melanjutkan dengan akun yang aktif.</p><div className="document-actions"><button className="invoice-button primary" onClick={() => window.location.replace(new URL('/ruang-kerja', window.location.origin).href)}>Buka ulang ruang kerja</button><a className="invoice-button subtle" href="/bantuan">Bantuan</a></div></section></main>;
  return <Workspace.Provider value={{ id, request, accountProfiles }}>{children}</Workspace.Provider>;
}

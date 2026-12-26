import Header from '@/components/Header';
import { Suspense, type ReactNode } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import WorkspaceBoundary from '@/components/WorkspaceBoundary';
import { accountId, mode } from '@/lib/beta-config';
import { pageWorkspaceHeader } from '@/lib/workspace-headers';

async function BoundPage({ children }: { children: ReactNode }) {
  const workspaceMode = mode();
  const id = workspaceMode === 'local' ? 'local' : (await headers()).get(pageWorkspaceHeader) ?? '';
  if (id !== 'local' && !accountId(id)) redirect('/masuk');
  return <WorkspaceBoundary key={id} id={id} accountProfiles={workspaceMode === 'public'}><Header />{children}</WorkspaceBoundary>;
}

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<main className="invoice-workspace"><section className="invoice-section workspace-state" role="status"><p className="workspace-state-title">Memuat ruang kerja…</p><p>Menyiapkan akses dan daftar invoice.</p></section></main>}><BoundPage>{children}</BoundPage></Suspense>;
}

import { NextRequest, NextResponse } from 'next/server';
import { betaConfig, mode } from '@/lib/beta-config';
import { betaAuth, privateResponse, verifyBetaUser } from '@/lib/beta-auth';
import { onlineStorageReady } from '@/lib/online-storage';
import { pageWorkspaceHeader } from '@/lib/workspace-headers';

export async function proxy(request: NextRequest) {
  const page = (account: string) => {
    const headers = new Headers(request.headers);
    headers.set(pageWorkspaceHeader, account);
    return NextResponse.next({ request: { headers } });
  };
  if (request.nextUrl.pathname === '/') {
    return mode() === 'local' ? NextResponse.redirect(new URL('/ruang-kerja', request.url)) : NextResponse.next();
  }
  if (mode() === 'local') return page('local');
  const config = betaConfig();
  const login = () => NextResponse.redirect(new URL('/masuk', config?.origin ?? request.url));
  if (!config || !onlineStorageReady()) return privateResponse(login());
  const auth = betaAuth(request, config);
  try {
    const user = await verifyBetaUser(auth);
    return user.status === 200 ? auth.respond(page(user.id), user.id) : auth.respond(login(), null);
  } catch { return auth.respond(login(), null); }
}

export const config = { matcher: ['/', '/ruang-kerja', '/invoices/:path*', '/pelanggan/:path*', '/profil-bisnis/:path*', '/katalog/:path*'] };

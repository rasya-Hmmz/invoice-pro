import { connection, NextRequest, NextResponse } from 'next/server';
import { betaConfig, mode } from './beta-config';
import { betaAuth, isSameOrigin, privateResponse, verifyBetaUser } from './beta-auth';
import { inInvoiceWorkspace } from './beta-db';
import { onlineStorageReady } from './online-storage';
import { inPostgresWorkspace } from './postgres-workspace';
import { sqliteRequest } from './invoice-query';
import { invoiceFailure } from './invoice-response';
import { expectedWorkspaceHeader, workspaceChangedHeader } from './workspace-headers';

const errors = { 409: 'Akun sudah berganti. Muat ulang halaman tanpa menyimpan isian lama.', 401: 'Masuk untuk membuka invoice.', 403: 'Akses beta tidak tersedia.', 503: 'Ruang kerja beta belum tersedia.' };
export const betaError = (status: keyof typeof errors) => privateResponse(NextResponse.json({ error: errors[status] }, { status, ...(status === 409 ? { headers: { [workspaceChangedHeader]: '1' } } : {}) }));

export function withInvoiceAccess<C>(handle: (request: NextRequest, context: C, canApprove: boolean, workspaceId?: string) => Response | Promise<Response>) {
  return async (request: NextRequest, context: C) => {
    await connection();
    try {
      if (mode() === 'local') return await sqliteRequest(() => handle(request, context, false));
      const config = betaConfig();
      if (!config || !onlineStorageReady()) return betaError(503);
      const write = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
      if (write && !isSameOrigin(request)) return betaError(403);
      const auth = betaAuth(request, config);
      const verified = await verifyBetaUser(auth);
      if (verified.status !== 200) return auth.respond(betaError(verified.status));
      if (request.headers.get(expectedWorkspaceHeader) !== verified.id) return auth.respond(betaError(409));
      // Each verified account owns only the workspace selected by its session.
      const canApprove = verified.emailVerified;
      const response = mode() === 'public'
        ? await inPostgresWorkspace(verified.id, write, () => handle(request, context, canApprove, verified.id))
        : await inInvoiceWorkspace(verified.id, () => sqliteRequest(() => handle(request, context, canApprove, verified.id)));
      return auth.respond(new NextResponse(response.body, { status: response.status, statusText: response.statusText, headers: response.headers }));
    } catch (error) { return privateResponse(invoiceFailure(error)); }
  };
}

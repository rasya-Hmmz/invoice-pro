import { withInvoiceAccess } from '@/lib/invoice-access';
import { NextResponse } from 'next/server';
import { exportBackup, readBackup, restoreBackup } from '@/lib/invoice-backup';
import { invoiceFailure } from '@/lib/invoice-response';
import { mode } from '@/lib/beta-config';
import { backupByteLimit } from '@/lib/backup-format';

const limit = () => backupByteLimit(mode() === 'public');

async function handleGET(_request: Request, _context: unknown, _canApprove: boolean, workspaceId?: string) {
  try {
    const archive = await exportBackup(workspaceId);
    const body = JSON.stringify(archive);
    if (Buffer.byteLength(body) > limit()) return NextResponse.json({ error: 'Database terlalu besar untuk cadangan lewat browser. Hubungi pengelola untuk cadangan database.' }, { status: 413 });
    return new Response(body, { headers: {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="invoice-pro-${archive.exported_at.slice(0, 10)}.json"`,
    } });
  } catch (error) { return invoiceFailure(error); }
}

async function handlePOST(request: Request, _context: unknown, _canApprove: boolean, workspaceId?: string) {
  try { return NextResponse.json(await restoreBackup(await readBackup(request, limit(), workspaceId))); }
  catch (error) { return invoiceFailure(error); }
}

export const GET = withInvoiceAccess(handleGET);
export const POST = withInvoiceAccess(handlePOST);

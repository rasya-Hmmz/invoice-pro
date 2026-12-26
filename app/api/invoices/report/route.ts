import { withInvoiceAccess } from '@/lib/invoice-access';
import { NextResponse } from 'next/server';
import { invoiceReport } from '@/lib/invoice-report';
import { invoiceFailure } from '@/lib/invoice-response';
import { isReportKind, isReportMonth, reportFilename } from '@/lib/report-options';

async function handleGET(request: Request) {
  const search = new URL(request.url).searchParams;
  const kind = search.get('kind'), month = search.get('month');
  if (!isReportKind(kind) || !isReportMonth(month)) {
    return NextResponse.json({ error: 'Pilih jenis rekap dan bulan yang valid.' }, { status: 400 });
  }
  try {
    const { csv, count } = await invoiceReport(kind, month);
    return new Response(csv, { headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${reportFilename(kind, month)}"`,
      'Cache-Control': 'no-store',
      'X-Report-Rows': String(count),
    } });
  } catch (error) { return invoiceFailure(error); }
}

export const GET = withInvoiceAccess(handleGET);

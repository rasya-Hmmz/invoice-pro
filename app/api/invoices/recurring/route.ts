import { NextResponse } from 'next/server';
import { withInvoiceAccess } from '@/lib/invoice-access';
import { InvoiceInputError, parseInvoiceBody } from '@/lib/invoice-input';
import { invoiceNotFound } from '@/lib/invoice-response';
import { recurringDay } from '@/lib/invoice-recurring';
import { createRecurringSchedule, generateRecurringDraft, listRecurringSchedules, listRecurringSources, setRecurringPaused } from '@/lib/invoice-store';

export const GET = withInvoiceAccess(async () => {
  const schedules = await listRecurringSchedules();
  const sources = await listRecurringSources();
  return NextResponse.json({ schedules, sources, today: recurringDay() }, { headers: { 'Cache-Control': 'no-store' } });
});

export const POST = withInvoiceAccess(async request => {
  const { action, sourceId, frequency, firstDate, occurrence, paused } = await parseInvoiceBody(request);
  if (typeof sourceId !== 'number' || !Number.isSafeInteger(sourceId) || sourceId < 1) throw new InvoiceInputError('Pilih invoice sumber yang valid.');
  if (action === 'create' && (frequency === 'weekly' || frequency === 'monthly') && typeof firstDate === 'string') {
    const result = await createRecurringSchedule({ sourceId, frequency, firstDate });
    return result ? NextResponse.json(result, { status: result.kind === 'created' ? 201 : 200 }) : invoiceNotFound();
  }
  if (action === 'pause' && typeof paused === 'boolean') {
    return await setRecurringPaused(sourceId, paused) ? NextResponse.json({ paused }) : invoiceNotFound();
  }
  if (action === 'generate' && typeof occurrence === 'string') {
    const result = await generateRecurringDraft(sourceId, occurrence, recurringDay());
    if (result.kind === 'missing') return invoiceNotFound();
    if (result.kind === 'gone') return NextResponse.json({ error: 'Periode sudah dibuat. Invoice tersebut tidak lagi tersedia.' }, { status: 410 });
    if (result.kind === 'not_ready') return NextResponse.json({ error: 'Periode belum bisa dibuat. Muat ulang dan periksa tanggal serta status jadwal.' }, { status: 422 });
    return NextResponse.json(result, { status: result.kind === 'created' ? 201 : 200 });
  }
  throw new InvoiceInputError('Data jadwal berulang tidak valid.');
});

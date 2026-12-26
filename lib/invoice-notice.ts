export const invoiceNoticeKey = 'invoice-pro:last-save:v1';

export function consumeInvoiceNotice(id: string, saved: string | null) {
  const notice: 'new' | 'edit' | null = saved === `new:${id}` ? 'new' : saved === `edit:${id}` ? 'edit' : null;
  return { notice, clear: notice !== null };
}

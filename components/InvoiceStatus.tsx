import { statusLabel } from '@/lib/invoice-format';

export const overdueLabel = 'Lewat jatuh tempo';
export const partialLabel = 'Dibayar sebagian';

export default function InvoiceStatus({ status, overdue = false, partial = false }: { status: string; overdue?: boolean; partial?: boolean }) {
  if (partial) return <span className="payment-badges">
    <span className="invoice-status" data-status="partial">{partialLabel}</span>
    {overdue && <span className="invoice-status" data-status="overdue">{overdueLabel}</span>}
  </span>;
  return <span className="invoice-status" data-status={overdue ? 'overdue' : status}>{overdue ? overdueLabel : statusLabel[status] ?? status}</span>;
}

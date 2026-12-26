import StoredReceipt from '@/components/StoredReceipt';
import { Suspense } from 'react';

type Props = { params: Promise<{ id: string }> };

async function ReceiptRecord({ params }: Props) {
  const { id } = await params;
  return <StoredReceipt key={id} id={id} />;
}

export default function ReceiptPage({ params }: Props) {
  return <Suspense fallback={<div className="invoice-loading invoice-workspace" role="status">Memuat kuitansi…</div>}>
    <ReceiptRecord params={params} />
  </Suspense>;
}

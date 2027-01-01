import { browserWorkspace } from './browser-workspace';
import type { InvoiceWithItems } from '../types';

type Saved = { record: InvoiceWithItems; version: string; canApprove: boolean };
let pending: { account: string; expires: number; data: Saved } | undefined;

export function rememberSavedInvoice(account: string, record: InvoiceWithItems, headers: Headers) {
  pending = undefined;
  const version = headers.get('Invoice-Edit-Version');
  const permission = headers.get('Invoice-Can-Approve');
  if (!version || (permission !== '0' && permission !== '1')) return;
  pending = { account, expires: Date.now() + 15000, data: { record, version, canApprove: permission === '1' } };
}

export function takeSavedInvoice(account: string, id: string): Saved | undefined {
  const saved = pending;
  pending = undefined;
  if (!saved || saved.expires <= Date.now() || saved.account !== account || String(saved.data.record.id) !== id) return;
  if (account !== 'local' && browserWorkspace() !== account) return;
  return saved.data;
}

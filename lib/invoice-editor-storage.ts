import type { InvoiceWithItems } from '@/types';
import { emptySender, getSender, type SenderProfile } from './sender-profile';
import { localDate } from './invoice-calendar';
import { browserStorageKey } from './browser-workspace';

export type EditorRow = { key: number; description: string; quantity: string; unit_price: string };
export type EditorForm = SenderProfile & {
  sender_country_code: string; client_country_code: string;
  client_name: string; client_email: string;
  client_address: string; issue_date: string; due_date: string; tax: string; notes: string; status: string; paid_date: string;
};
type Draft = { form: EditorForm; rows: EditorRow[]; remember: boolean; createKey?: string };
const senderKey = 'invoice-pro:sender:v1';
export const emptyRow = (key: number): EditorRow => ({ key, description: '', quantity: '1', unit_price: '' });

function read(key: string, account: string): unknown {
  const raw = localStorage.getItem(browserStorageKey(key, account));
  try { return raw === null ? null : JSON.parse(raw); } catch { return null; }
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function createKeyOf(value: unknown) {
  return record(value) && typeof value.createKey === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value.createKey) ? value.createKey : null;
}
export function readSender(account: string): SenderProfile | null {
  const sender = getSender(read(senderKey, account));
  return Object.values(sender).some(Boolean) ? sender : null;
}
export function writeSender(sender: SenderProfile, account: string) {
  if (Object.values(sender).some(Boolean)) localStorage.setItem(browserStorageKey(senderKey, account), JSON.stringify(sender));
  else localStorage.removeItem(browserStorageKey(senderKey, account));
}
export function readDraft(key: string, baseline: EditorForm, account: string): Draft | null {
  return parseDraft(read(key, account), baseline);
}
export function readEditDraft(key: string, baseline: EditorForm, account: string, version: string | undefined) {
  const value = read(key, account);
  const draft = parseDraft(value, baseline);
  const stale = Boolean(draft && (!version || !record(value) || value.edit_version !== version));
  return { draft: stale ? null : draft, stale };
}
function parseDraft(value: unknown, baseline: EditorForm): Draft | null {
  if (!record(value) || !record(value.form) || !Array.isArray(value.rows) || !value.rows.length || typeof value.remember !== 'boolean') return null;
  const formValue = { sender_country_code: baseline.sender_country_code, client_country_code: baseline.client_country_code, paid_date: baseline.paid_date, sender_address: baseline.sender_address, sender_contact: baseline.sender_contact, sender_logo: baseline.sender_logo, ...value.form } as Record<string, unknown>;
  const fields = Object.keys(baseline) as (keyof EditorForm)[];
  if (!fields.every(field => typeof formValue[field] === 'string')) return null;
  if (!['draft', 'sent', 'paid', baseline.status].includes(formValue.status as string)) return null;
  if (!value.rows.every(row => record(row) && typeof row.description === 'string' && typeof row.quantity === 'string' && typeof row.unit_price === 'string')) return null;
  const createKey = createKeyOf(value);
  return { form: { ...Object.fromEntries(fields.map(field => [field, formValue[field]])), sender_logo: getSender(formValue).sender_logo } as EditorForm,
    rows: value.rows.map((row, key) => ({ key, description: row.description, quantity: row.quantity, unit_price: row.unit_price })), remember: value.remember,
    ...(createKey === null ? {} : { createKey }) };
}
export function writeDraft(key: string, draft: Draft | null, account: string, version?: string) {
  if (draft) {
    localStorage.setItem(browserStorageKey(key, account), JSON.stringify(version ? { ...draft, edit_version: version } : draft));
    return;
  }
  if (version) {
    const cached = read(key, account);
    if (!record(cached) || cached.edit_version !== version) return;
  }
  localStorage.removeItem(browserStorageKey(key, account));
}

// Don't overwrite or clear a pending create belonging to another editor tab.
export function writeCreateDraft(key: string, draft: Draft | null, account: string, expected: string | null) {
  if (createKeyOf(read(key, account)) !== expected) return false;
  writeDraft(key, draft && expected ? { ...draft, createKey: expected } : draft, account);
  return true;
}

export function saveCreateDraft(key: string, draft: Draft, account: string, previous: string | null) {
  const cached = createKeyOf(read(key, account));
  if (cached && previous && cached !== previous) throw new Error('Draf sudah berganti.');
  const createKey = previous ?? cached ?? crypto.randomUUID();
  writeDraft(key, { ...draft, createKey }, account);
  return createKey;
}
export function initialEditor(invoice?: InvoiceWithItems, copy?: InvoiceWithItems, now?: Date, sender?: SenderProfile | null): Draft {
  const source = invoice ?? copy;
  const due = now && new Date(now);
  if (due) due.setDate(due.getDate() + 14);
  return {
    form: {
      ...(source ? getSender(source) : sender ?? emptySender),
      sender_country_code: source?.sender_country_code ?? '', client_country_code: source?.client_country_code ?? '',
      client_name: source?.client_name ?? '', client_email: source?.client_email ?? '', client_address: source?.client_address ?? '',
      issue_date: invoice?.issue_date ?? (now ? localDate(now) : ''), due_date: invoice?.due_date ?? (due ? localDate(due) : ''),
      tax: source ? String(+(source.tax_rate * 100).toFixed(2)) : '0', notes: source?.notes ?? '', status: invoice?.status ?? 'draft', paid_date: invoice?.paid_date ?? '',
    },
    rows: source?.items.length ? source.items.map((item, key) => ({ key, description: item.description, quantity: String(item.quantity), unit_price: String(item.unit_price) })) : [emptyRow(0)],
    remember: !source && Boolean(sender),
  };
}

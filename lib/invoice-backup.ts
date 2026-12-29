import { paymentDetail } from './payment-details';
import { invoiceTransaction, statement } from './invoice-query';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { betaConfig, mode } from './beta-config';
import { BACKUP_FORMAT, BACKUP_VERSION, MAX_BACKUP_BYTES } from './backup-format';
import { InvoiceInputError } from './invoice-input';
import { validCountry } from './invoice-country';
import { isSenderLogo, senderLimits } from './sender-profile';
import { isCalendarDate } from './invoice-calendar';
import { auditReason, isAuditTime } from './invoice-history';
import { MAX_PAYMENT_MINOR, toMinor } from './payment-amount';
import type { Invoice, InvoiceItem } from '../types';

const required = ['invoice_number', 'client_name', 'issue_date', 'due_date', 'status', 'created_at', 'updated_at'] as const;
const optional = ['sender_name', 'sender_address', 'sender_contact', 'sender_logo', 'payment_info', 'client_email', 'client_address', 'notes', 'paid_date', 'revision_of', 'canceled_at', 'cancel_reason'] as const;
const amounts = ['subtotal', 'tax_rate', 'tax_amount', 'total'] as const;
type RecordData = Record<(typeof required)[number] | (typeof optional)[number], string> & Record<(typeof amounts)[number], number>;
type LineData = { description: string; quantity: number; unit_price: number; amount: number; sort_order: number };
type BackupPayment = { method: string; reference: string; paid_date: string; amount_minor: number; voided_at: string; void_reason: string };
type BackupInvoice = RecordData & { sender_country_code: string; client_country_code: string; items: LineData[]; payments: BackupPayment[]; price_approved_at: string; price_audit: string };
const invalid = () => new InvoiceInputError('File cadangan tidak valid atau tidak didukung.');

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}
function safeText(value: unknown) {
  if (typeof value !== 'string') throw invalid();
  return value;
}
function safeNumber(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw invalid();
  return value;
}

function draftProof(invoice: BackupInvoice | (Invoice & { items: InvoiceItem[]; price_audit: string; payments: BackupPayment[] }), workspaceId?: string) {
  const secret = betaConfig()?.secret;
  if (!workspaceId || !secret || mode() === 'local') throw invalid();
  const key = createHmac('sha256', secret).update('invoice-pro/approved-draft-backup/v1').digest();
  const fields = [...required, ...optional, ...amounts].map(name => invoice[name]);
  if (invoice.sender_country_code || invoice.client_country_code) fields.push(invoice.sender_country_code, invoice.client_country_code);
  const items = invoice.items.map(item => [item.description, item.quantity, item.unit_price, item.amount, item.sort_order]);
  const data = [mode(), workspaceId, BACKUP_VERSION, fields, items, invoice.price_approved_at];
  if (invoice.price_audit || invoice.revision_of) {
    const payments = invoice.payments.map(({ amount_minor, paid_date, voided_at, void_reason, method, reference }) => {
      // Preserve the signed field order of backups created before payment details existed.
      const original = { amount_minor, paid_date, voided_at, void_reason };
      return method || reference ? { ...original, method, reference } : original;
    });
    data.push(invoice.price_audit, JSON.stringify(payments));
  }
  return createHmac('sha256', key).update(JSON.stringify(data)).digest();
}

function decodeBackup(value: unknown, workspaceId?: string): BackupInvoice[] {
  const backup = record(value);
  if (backup.format !== BACKUP_FORMAT || (backup.version !== BACKUP_VERSION && backup.version !== 2 && backup.version !== 1) || !Array.isArray(backup.invoices)) throw invalid();
  const numbers = new Set<string>();
  return backup.invoices.map(entry => {
    const invoice = record(entry);
    const sender_country_code = Object.hasOwn(invoice, 'sender_country_code') ? invoice.sender_country_code : '';
    const client_country_code = Object.hasOwn(invoice, 'client_country_code') ? invoice.client_country_code : '';
    if (!validCountry(sender_country_code) || !validCountry(client_country_code)) throw invalid();
    const fields = Object.fromEntries([
      ...required.map(key => [key, safeText(invoice[key])]),
      ...optional.map(key => [key, safeText(invoice[key] ?? '')]),
      ...amounts.map(key => [key, safeNumber(invoice[key])]),
    ]) as RecordData;
    if ((fields.sender_logo && !isSenderLogo(fields.sender_logo)) || fields.sender_address.length > senderLimits.sender_address || fields.sender_contact.length > senderLimits.sender_contact) throw invalid();
    if (fields.paid_date && (fields.status !== 'paid' || !isCalendarDate(fields.paid_date))) throw invalid();
    if (!fields.invoice_number.trim() || numbers.has(fields.invoice_number) || !Array.isArray(invoice.items)) throw invalid();
    if (!['draft', 'sent', 'paid', 'canceled', 'archived'].includes(fields.status)) throw invalid();
    if (fields.revision_of.length > 200 || fields.revision_of === fields.invoice_number) throw invalid();
    const audited = fields.status === 'canceled' || fields.status === 'archived';
    if (audited ? !isAuditTime(fields.canceled_at) || !auditReason(fields.cancel_reason) : fields.canceled_at || fields.cancel_reason) throw invalid();
    numbers.add(fields.invoice_number);
    const items = invoice.items.map((value, index) => {
      const item = record(value);
      const order = safeNumber(item.sort_order ?? index);
      if (!Number.isSafeInteger(order)) throw invalid();
      return { description: safeText(item.description), quantity: safeNumber(item.quantity), unit_price: safeNumber(item.unit_price), amount: safeNumber(item.amount), sort_order: order };
    });
    if (backup.version !== 1 && !Array.isArray(invoice.payments)) throw invalid();
    const payments = backup.version !== 1 ? (invoice.payments as unknown[]).map(value => {
      const row = record(value);
      const amount_minor = safeNumber(row.amount_minor);
      if (!Number.isSafeInteger(amount_minor) || amount_minor < 1 || amount_minor > MAX_PAYMENT_MINOR || !isCalendarDate(row.paid_date)) throw invalid();
      const voided_at = safeText(row.voided_at ?? ''), void_reason = safeText(row.void_reason ?? '');
      if (voided_at ? !isAuditTime(voided_at) || !auditReason(void_reason) : void_reason) throw invalid();
      const method = paymentDetail(row.method, 40);
      const reference = paymentDetail(row.reference, 100);
      if (method === null || reference === null) throw invalid();
      return { method, reference, amount_minor, paid_date: row.paid_date, voided_at, void_reason };
    }) : [];
    if (payments.length) {
      if (fields.status === 'archived') throw invalid();
      const total = toMinor(fields.total);
      let paid = 0, latest = '';
      for (const entry of payments) {
        if (entry.voided_at) continue;
        paid += entry.amount_minor;
        if (paid > total || paid > MAX_PAYMENT_MINOR) throw invalid();
        if (entry.paid_date > latest) latest = entry.paid_date;
      }
      if (paid > 0) {
        if (fields.status !== (paid === total ? 'paid' : 'sent') || fields.paid_date !== (paid === total ? latest : '')) throw invalid();
      } else if (!['sent', 'canceled'].includes(fields.status) && !(fields.status === 'paid' && total === 0)) throw invalid();
    }
    const price_audit = safeText(invoice.price_audit ?? '');
    const price_approved_at = fields.status === 'draft' || price_audit ? safeText(invoice.price_approved_at ?? '') : '';
    const decoded = { ...fields, sender_country_code, client_country_code, items, payments, price_approved_at, price_audit };
    if (Object.hasOwn(invoice, 'price_revocations')) throw invalid();
    if (mode() !== 'local' && price_audit) {
      const audit = record(JSON.parse(price_audit));
      if (Object.hasOwn(audit, 'revocations')) {
        if (!Array.isArray(audit.revocations) || !Array.isArray(audit.history) ||
          (price_approved_at ? audit.approver !== workspaceId : Object.hasOwn(audit, 'approver'))) throw invalid();
        for (const entry of audit.revocations) {
          const event = record(entry);
          if (Object.keys(event).length !== 6 || !workspaceId || event.actor !== workspaceId || event.approved_by !== workspaceId ||
            !isAuditTime(safeText(event.approved_at)) || !isAuditTime(safeText(event.at)) || !auditReason(event.reason) ||
            auditReason(event.reason) !== event.reason || safeNumber(event.total) <= 0) throw invalid();
        }
      }
    }
    if (mode() === 'local' && price_audit) {
      const audit = record(JSON.parse(price_audit || '{}'));
      if (!fields.revision_of || !Array.isArray(audit.history) || !audit.history.length || Object.keys(audit).length !== 1) throw invalid();
      let last;
      for (const entry of audit.history) {
        const event = record(entry);
        if (Object.keys(event).length !== 4 || Object.hasOwn(event, 'actor') || !auditReason(event.reason) || !isAuditTime(safeText(event.at))) throw invalid();
        for (const value of [event.before, event.after]) {
          const snapshot = record(value);
          if (!Array.isArray(snapshot.items) || Object.keys(snapshot).length !== 3) throw invalid();
          safeNumber(snapshot.total); safeNumber(snapshot.tax_rate);
          for (const entry of snapshot.items) {
            const line = record(entry);
            if (Object.keys(line).length !== 3) throw invalid();
            safeText(line.description); safeNumber(line.quantity); safeNumber(line.unit_price);
          }
        }
        if (last && JSON.stringify(last) !== JSON.stringify(event.before)) throw invalid();
        last = event.after;
      }
      const current = { tax_rate: fields.tax_rate, total: fields.total, items: items.map(({ description, quantity, unit_price }) => ({ description, quantity, unit_price })) };
      if (JSON.stringify(last) !== JSON.stringify(current)) throw invalid();
    }
    if (price_approved_at || Object.hasOwn(invoice, 'draft_proof') || (mode() !== 'local' && (fields.revision_of || price_audit))) {
      const proof = invoice.draft_proof;
      if (backup.version !== BACKUP_VERSION || (price_approved_at && !isAuditTime(price_approved_at)) || typeof proof !== 'string' || !/^[a-f0-9]{64}$/.test(proof) || !timingSafeEqual(Buffer.from(proof, 'hex'), draftProof(decoded, workspaceId))) {
        throw new InvoiceInputError('Persetujuan draf tidak dapat diverifikasi. Gunakan cadangan asli dari ruang kerja yang sama.');
      }
    }
    return decoded;
  });
}

export function exportBackup(workspaceId?: string) {
  return invoiceTransaction(async () => {
    const invoices = (await statement('SELECT * FROM invoices ORDER BY id').all()) as (Invoice & { price_audit: string })[];
    const rows = (await statement('SELECT * FROM invoice_items ORDER BY invoice_id, sort_order, id').all()) as (InvoiceItem & { invoice_id: number })[];
    const parts = new Map<number, InvoiceItem[]>();
    for (const row of rows) {
      let list = parts.get(row.invoice_id);
      if (!list) { list = []; parts.set(row.invoice_id, list); }
      list.push(row);
    }
    const paymentRows = (await statement('SELECT invoice_id, amount_minor, paid_date, method, reference, voided_at, void_reason FROM invoice_payments ORDER BY paid_date, id').all()) as (BackupPayment & { invoice_id: number })[];
    const payments = new Map<number, BackupPayment[]>();
    for (const { invoice_id, ...row } of paymentRows) {
      const existing = payments.get(invoice_id);
      if (existing) existing.push(row);
      else payments.set(invoice_id, [row]);
    }
    const archive = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exported_at: new Date().toISOString(),
      invoices: invoices.map(inv => {
        const row = { ...inv, items: parts.get(inv.id) ?? [], payments: payments.get(inv.id) ?? [] };
        if (mode() === 'local' || (!row.revision_of && !row.price_audit && !row.price_approved_at)) return row;
        const approved = { ...row, price_approved_at: row.price_approved_at };
        return { ...approved, draft_proof: draftProof(approved, workspaceId).toString('hex') };
      }) };
    return archive;
  }, false);
}

export async function readBackup(request: Request, maxBytes = MAX_BACKUP_BYTES, workspaceId?: string) {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' || !request.body) throw invalid();
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0;
  let text = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        throw new InvoiceInputError(`File cadangan maksimal ${maxBytes / 1024 / 1024} MB.`);
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    return decodeBackup(JSON.parse(text), workspaceId);
  } catch (error) {
    if (error instanceof InvoiceInputError) throw error;
    throw invalid();
  } finally {
    reader.releaseLock();
  }
}

export function restoreBackup(invoices: BackupInvoice[]) {
  return invoiceTransaction(async () => {
    const find = statement('SELECT 1 FROM invoices WHERE invoice_number = ?');
    const insert = statement(`INSERT INTO invoices (invoice_number, client_name, issue_date, due_date, status, created_at, updated_at,
      sender_name, sender_address, sender_contact, sender_logo, payment_info, client_email, client_address, notes, paid_date, revision_of, canceled_at, cancel_reason, subtotal, tax_rate, tax_amount, total, price_approved_at, price_audit,
      sender_country_code, client_country_code)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insertItem = statement('INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, amount, sort_order) VALUES (?, ?, ?, ?, ?, ?)');
    const insertPayment = statement('INSERT INTO invoice_payments (invoice_id, amount_minor, paid_date, voided_at, void_reason, method, reference) VALUES (?, ?, ?, ?, ?, ?, ?)');
    let restored = 0;
    for (const invoice of invoices) {
      if (await find.get(invoice.invoice_number)) continue;
      if (invoice.revision_of && !['archived','canceled'].includes(invoice.status) && await statement("SELECT 1 FROM invoices WHERE revision_of=? AND status NOT IN ('archived','canceled')").get(invoice.revision_of)) throw invalid();
      const id = Number((await insert.run(...[...required, ...optional, ...amounts].map(key => invoice[key]), invoice.price_approved_at, invoice.price_audit, invoice.sender_country_code, invoice.client_country_code)).lastInsertRowid);
      for (const item of invoice.items) await insertItem.run(id, item.description, item.quantity, item.unit_price, item.amount, item.sort_order);
      for (const entry of invoice.payments) await insertPayment.run(id, entry.amount_minor, entry.paid_date, entry.voided_at, entry.void_reason, entry.method, entry.reference);
      restored++;
    }
    if (mode() === 'local') for (const invoice of invoices) {
      if (!invoice.revision_of) continue;
      const source = await statement('SELECT id, tax_rate, total, status FROM invoices WHERE invoice_number=?').get(invoice.revision_of) as {id: number; tax_rate: number; total: number; status: string} | undefined;
      if (!source || !['sent','paid','canceled'].includes(source.status)) throw invalid();
      const items = await statement('SELECT description, quantity, unit_price FROM invoice_items WHERE invoice_id=? ORDER BY sort_order,id').all(source.id);
      const initial = invoice.price_audit ? JSON.parse(invoice.price_audit).history[0].before : {
        tax_rate: invoice.tax_rate, total: invoice.total, items: invoice.items.map(({description, quantity, unit_price}) => ({description, quantity, unit_price})),
      };
      if (JSON.stringify(initial) !== JSON.stringify({tax_rate: source.tax_rate, total: source.total, items})) throw invalid();
    }
    return { restored, skipped: invoices.length - restored };
  });
}

import { createHash } from 'node:crypto';
import { mode } from './beta-config';
import { generateInvoiceNumber } from './db';
import { invoiceTransaction, statement } from './invoice-query';
import { InvoiceInputError, readInvoiceInput } from './invoice-input';
import { isCalendarDate } from './invoice-calendar';
import { InvoiceEditConflict, invoiceEditVersion } from './invoice-edit-version';
import { auditReason } from './invoice-history';
import { MAX_PAYMENT_MINOR, paymentAmounts, toMinor } from './payment-amount';
import type { Invoice, InvoiceItem, InvoicePayment, InvoiceWithItems } from '../types';

type Draft = ReturnType<typeof readInvoiceInput>;

function validateIssueTotal(total: number) {
  if (toMinor(total) <= 0) throw new InvoiceInputError('Total invoice harus lebih dari nol sebelum diterbitkan.');
}

export async function listInvoices() {
  const rows = (await statement(`SELECT id, invoice_number, sender_name, payment_info, client_name, client_email, client_address,
    issue_date, due_date, paid_date, notes, subtotal, tax_rate, tax_amount, total, status, price_approved_at, created_at, updated_at,
    (SELECT count(*) FROM invoice_items WHERE invoice_id = invoices.id) AS item_count,
    (SELECT COALESCE(sum(amount_minor), 0) FROM invoice_payments WHERE invoice_id = invoices.id AND voided_at = '') AS recorded_minor
    FROM invoices ORDER BY id DESC`).all()) as (Invoice & { recorded_minor: number })[];
  return rows.map(({ recorded_minor, ...invoice }) => ({ ...invoice, ...paymentAmounts(invoice.total, invoice.status, recorded_minor) }));
}

export async function findInvoice(id: number): Promise<InvoiceWithItems | null> {
  const row = (await statement('SELECT * FROM invoices WHERE id = ?').get(id)) as (Invoice & { price_audit: string }) | undefined;
  if (!row) return null;
  const { price_audit, ...invoice } = row;
  const audit = JSON.parse(price_audit || '{}');
  const items = (await statement('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order, id').all(id)) as InvoiceItem[];
  const payments = (await statement('SELECT id, amount_minor / 100.0 AS amount, paid_date, voided_at, void_reason FROM invoice_payments WHERE invoice_id = ? ORDER BY paid_date, id').all(id)) as InvoicePayment[];
  const recorded = payments.reduce((sum, row) => sum + (row.voided_at ? 0 : toMinor(row.amount)), 0);
  return { ...invoice, price_history: audit.history ?? [], price_approved_by: audit.approver, ...paymentAmounts(invoice.total, invoice.status, recorded), items, payments };
}

async function writeItems(id: number, items: InvoiceItem[]) {
  const insert = statement('INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, amount, sort_order) VALUES (?, ?, ?, ?, ?, ?)');
  for (const [index, row] of items.entries()) await insert.run(id, row.description, row.quantity, row.unit_price, row.amount ?? 0, index);
}

function values(draft: Draft) {
  return [draft.sender_name, draft.sender_address, draft.sender_contact, draft.sender_logo, draft.payment_info, draft.client_name, draft.client_email, draft.client_address,
    draft.issue_date, draft.due_date, draft.paid_date, draft.notes, draft.status, draft.tax_rate, draft.subtotal, draft.tax_amount, draft.total, draft.sender_country_code, draft.client_country_code];
}

async function insertInvoice(draft: Draft, revisionOf = '') {
  const used = statement('SELECT 1 FROM invoices WHERE invoice_number = ?');
  let number = generateInvoiceNumber();
  for (let attempt = 0; await used.get(number); attempt++) {
    if (attempt >= 12) throw new Error('Could not reserve an invoice number');
    number = generateInvoiceNumber();
  }
  const row = await statement(`INSERT INTO invoices (invoice_number, sender_name, sender_address, sender_contact, sender_logo, payment_info, client_name, client_email, client_address,
    issue_date, due_date, paid_date, notes, status, tax_rate, subtotal, tax_amount, total, sender_country_code, client_country_code, revision_of)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(number, ...values(draft), revisionOf);
  const id = Number(row.lastInsertRowid);
  await writeItems(id, draft.items);
  return findInvoice(id);
}

type CreateResult = { kind: 'created' | 'replayed'; invoice: InvoiceWithItems }
  | { kind: 'conflict'; id: number } | { kind: 'gone' };

export function createInvoice(draft: Draft, requestKey: string | null): Promise<CreateResult> {
  // Fingerprint only normalized input, not derived totals, internal IDs or later edits.
  const hash = requestKey === null ? null : createHash('sha256').update(JSON.stringify([
    draft.sender_name, draft.sender_address, draft.sender_contact, draft.sender_logo, draft.payment_info,
    draft.client_name, draft.client_email, draft.client_address, draft.issue_date, draft.due_date,
    draft.paid_date, draft.notes, draft.status, draft.tax_rate,
    draft.items.map(({ description, quantity, unit_price }) => [description, quantity, unit_price]),
    ...(draft.sender_country_code || draft.client_country_code ? [draft.sender_country_code, draft.client_country_code] : []),
  ])).digest('hex');

  // Public writes hold the account advisory lock in withInvoiceAccess. SQLite
  // serializes writers with BEGIN IMMEDIATE in the account's own database.
  return invoiceTransaction(async () => {
    if (requestKey !== null) {
      const previous = await statement('SELECT invoice_id, request_hash FROM invoice_create_requests WHERE request_key = ?')
        .get(requestKey) as { invoice_id: number; request_hash: string } | undefined;
      if (previous) {
        const invoice = await findInvoice(previous.invoice_id);
        if (!invoice) return { kind: 'gone' };
        if (hash !== previous.request_hash) return { kind: 'conflict', id: invoice.id };
        return { kind: 'replayed', invoice };
      }
    }

    if (draft.status !== 'draft') {
      if (mode() !== 'local') throw new InvoiceInputError('Simpan sebagai draf dan setujui harga sebelum penerbitan.');
      validateIssueTotal(draft.total);
    }
    const invoice = await insertInvoice(draft);
    if (!invoice) throw new Error('Created invoice could not be read back');
    if (requestKey !== null) {
      await statement('INSERT INTO invoice_create_requests (request_key, request_hash, invoice_id) VALUES (?, ?, ?)')
        .run(requestKey, hash, invoice.id);
    }
    return { kind: 'created', invoice };
  });
}

export function reviseInvoice(id: number) {
  return invoiceTransaction(async () => {
    const source = await findInvoice(id);
    if (!source) return null;
    if ((source.status !== 'sent' && source.status !== 'canceled') || (source.amount_paid ?? 0) > 0) {
      throw new InvoiceInputError('Revisi hanya tersedia untuk invoice terbit tanpa pembayaran aktif.');
    }
    const existing = (await statement("SELECT id FROM invoices WHERE revision_of=? AND status NOT IN ('canceled','archived') ORDER BY id DESC LIMIT 1").get(source.invoice_number)) as { id: number } | undefined;
    if (existing) {
      const record = await findInvoice(existing.id);
      if (record?.status === 'draft' && !record.price_approved_at) return record;
      if (record?.status === 'draft') throw new InvoiceInputError('Draf pengganti sudah disetujui dan terkunci.');
      throw new InvoiceInputError('Invoice pengganti sudah diterbitkan.');
    }
    return insertInvoice(readInvoiceInput({ status: 'draft', paid_date: '', items: source.items }, source), source.invoice_number);
  });
}

export function updateInvoice(id: number, input: unknown, expectedVersion: string | null = null, canApprove = false, actor?: string) {
  return invoiceTransaction(async () => {
    const previous = await findInvoice(id);
    if (!previous) return null;
    // SQLite BEGIN IMMEDIATE or the public workspace transaction's advisory lock owns this comparison and write.
    if (expectedVersion !== null && invoiceEditVersion(previous) !== expectedVersion) throw new InvoiceEditConflict();
    const fields = input as Record<string, unknown>;
    const only = (...allowed: string[]) => Object.keys(fields).every(key => allowed.includes(key));
    if (previous.status === 'draft' && previous.price_approved_at && !(fields.status === 'sent' && only('status'))) {
      throw new InvoiceInputError('Harga sudah disetujui. Draf terkunci dan tidak dapat diubah atau diarsipkan.');
    }
    if (fields.action === 'approve_price') {
      if (!actor || !canApprove || mode() === 'local' || !expectedVersion || !only('action') || previous.status !== 'draft' || previous.payments?.length) {
        throw new InvoiceInputError('Persetujuan memerlukan draf aktif dan versi terbaru tanpa perubahan lain.');
      }
      validateIssueTotal(previous.total);
      await statement("UPDATE invoices SET price_approved_at=?, price_audit=?, updated_at=datetime('now') WHERE id=?").run(new Date().toISOString(), JSON.stringify({ history: previous.price_history, approver: actor }), id);
      return findInvoice(id);
    }
    if (Object.hasOwn(fields, 'action') || Object.hasOwn(fields, 'price_approved_at')) throw new InvoiceInputError('Data persetujuan tidak valid.');
    if (fields.status === 'canceled' || fields.status === 'archived') {
      const reason = auditReason(fields.reason);
      if (fields.status === 'archived') {
        if (!only('status', 'reason') || previous.status !== 'draft' || previous.payments?.length || !reason) {
          throw new InvoiceInputError('Hanya draf tanpa riwayat pembayaran yang bisa diarsipkan. Isi alasan pengarsipan.');
        }
      } else if (!only('status', 'reason') || previous.status !== 'sent' || (previous.amount_paid ?? 0) > 0 || !reason) {
        throw new InvoiceInputError('Hanya invoice Terkirim tanpa pembayaran aktif yang bisa dibatalkan. Isi alasan pembatalan.');
      }
      await statement("UPDATE invoices SET status=?, canceled_at=?, cancel_reason=?, updated_at=datetime('now') WHERE id=?")
        .run(fields.status, new Date().toISOString(), reason, id);
      return findInvoice(id);
    }
    if (previous.status !== 'draft') {
      const legacyDate = previous.status === 'paid' && !previous.paid_date && !previous.payments?.length;
      const zeroBalance = previous.status === 'sent' && previous.total === 0;
      if ((legacyDate || zeroBalance) && only('status', 'paid_date') && fields.status === 'paid' && isCalendarDate(fields.paid_date)) {
        await statement("UPDATE invoices SET status='paid', paid_date=?, updated_at=datetime('now') WHERE id=?").run(fields.paid_date, id);
        return findInvoice(id);
      }
      if (previous.status === 'archived') throw new InvoiceInputError('Draf yang diarsipkan tidak bisa diubah. Buat duplikat untuk memulai draf baru.');
      throw new InvoiceInputError('Invoice terbit tidak bisa diedit. Buat revisi atau catat pembayaran dari detail.');
    }
    if (fields.status === 'sent') {
      if ((mode() !== 'local' || previous.price_approved_at) && (!previous.price_approved_at || !expectedVersion)) {
        throw new InvoiceInputError('Setujui harga dan gunakan versi terbaru sebelum menandai terkirim.');
      }
      validateIssueTotal(previous.total);
      if (!only('status')) throw new InvoiceInputError('Simpan perubahan draf sebelum menandai terkirim.');
      if (previous.revision_of) {
        const source = (await statement('SELECT status FROM invoices WHERE invoice_number=?').get(previous.revision_of)) as { status: string } | undefined;
        if (source?.status !== 'canceled') throw new InvoiceInputError('Batalkan invoice asal sebelum menandai revisi terkirim.');
        if (await statement("SELECT 1 FROM invoices WHERE revision_of=? AND id<>? AND status IN ('sent','paid')").get(previous.revision_of, id)) {
          throw new InvoiceInputError('Invoice pengganti sudah diterbitkan.');
        }
      }
      await statement("UPDATE invoices SET status='sent', updated_at=datetime('now') WHERE id=?").run(id);
      return findInvoice(id);
    }
    const draft = readInvoiceInput(input, previous);
    if (['price_history', 'price_audit', 'price_approved_by', 'revision_of'].some(key => Object.hasOwn(fields, key))) throw new InvoiceInputError('Riwayat harga hanya dicatat oleh server.');
    if (previous.revision_of) {
      const changed = draft.tax_rate !== previous.tax_rate || draft.items.length !== previous.items.length || draft.items.some((item, index) => {
        const old = previous.items[index];
        return item.description !== old.description || item.quantity !== old.quantity || item.unit_price !== old.unit_price;
      });
      const reason = auditReason(fields.reason);
      if (changed && (!reason || (reason.match(/\p{L}/gu)?.length ?? 0) < 3)) {
        throw new InvoiceInputError('Jelaskan alasan perubahan harga revisi (minimal tiga huruf, maksimal 250 karakter).');
      }
      if (changed) {
        const snapshot = ({ items, tax_rate, total }: Pick<InvoiceWithItems, 'items' | 'tax_rate' | 'total'>) => ({
          tax_rate, total, items: items.map(({ description, quantity, unit_price }) => ({ description, quantity, unit_price })),
        });
        const history = [...(previous.price_history ?? []), { before: snapshot(previous), after: snapshot(draft), reason, at: new Date().toISOString(), actor }];
        await statement('UPDATE invoices SET price_audit=? WHERE id=?').run(JSON.stringify({ history }), id);
      }
    }
    if (draft.status !== 'draft') throw new InvoiceInputError('Tandai draf terkirim sebelum mencatat pembayaran.');
    await statement(`UPDATE invoices SET sender_name=?, sender_address=?, sender_contact=?, sender_logo=?, payment_info=?, client_name=?, client_email=?, client_address=?, issue_date=?, due_date=?, paid_date=?,
      notes=?, status=?, tax_rate=?, subtotal=?, tax_amount=?, total=?, sender_country_code=?, client_country_code=?, updated_at=datetime('now') WHERE id=?`).run(...values(draft), id);
    if (draft.replaceItems) {
      await statement('DELETE FROM invoice_items WHERE invoice_id=?').run(id);
      await writeItems(id, draft.items);
    } else if (previous.tax_rate !== draft.tax_rate) {
      const update = statement('UPDATE invoice_items SET amount=? WHERE invoice_id=? AND id=?');
      for (const row of draft.items) await update.run(row.amount ?? 0, id, row.id ?? 0);
    }
    return findInvoice(id);
  });
}

async function reconcilePayments(id: number, total: number) {
  const paid = (await statement("SELECT COALESCE(sum(amount_minor), 0) AS received, MAX(paid_date) AS latest FROM invoice_payments WHERE invoice_id=? AND voided_at=''").get(id)) as { received: number; latest: string | null };
  const settled = paid.received > 0 && paid.received === toMinor(total);
  await statement("UPDATE invoices SET status=?, paid_date=?, updated_at=datetime('now') WHERE id=?")
    .run(settled ? 'paid' : 'sent', settled ? paid.latest : '', id);
  return findInvoice(id);
}

export function recordPayment(id: number, input: Record<string, unknown>) {
  const { amount, paid_date: date, request_key: key } = input;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || Number(amount.toFixed(2)) !== amount || toMinor(amount) <= 0 || toMinor(amount) > MAX_PAYMENT_MINOR) {
    throw new InvoiceInputError('Nominal pembayaran harus lebih dari nol, dengan maksimal dua angka desimal.');
  }
  if (!isCalendarDate(date)) throw new InvoiceInputError('Tanggal pembayaran tidak valid.');
  if (key !== undefined && (typeof key !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(key))) throw new InvoiceInputError('ID pencatatan pembayaran tidak valid.');
  return invoiceTransaction(async () => {
    const invoice = await findInvoice(id);
    if (!invoice) return null;
    const minor = toMinor(amount);
    if (typeof key === 'string') {
      const previous = (await statement('SELECT amount_minor, paid_date FROM invoice_payments WHERE invoice_id=? AND request_key=?').get(id, key)) as { amount_minor: number; paid_date: string } | undefined;
      if (previous) {
        if (previous.amount_minor !== minor || previous.paid_date !== date) throw new InvoiceInputError('ID pencatatan ini sudah dipakai untuk pembayaran lain.');
        return invoice;
      }
    }
    if (invoice.status !== 'sent') throw new InvoiceInputError('Pembayaran baru hanya bisa dicatat untuk invoice Terkirim yang belum lunas.');
    if (minor > toMinor(invoice.balance_due ?? invoice.total)) throw new InvoiceInputError('Pembayaran melebihi sisa tagihan.');
    await statement('INSERT INTO invoice_payments (invoice_id, amount_minor, paid_date, request_key) VALUES (?, ?, ?, ?)').run(id, minor, date, key ?? null);
    return reconcilePayments(id, invoice.total);
  });
}

export function voidPayment(id: number, paymentId: number, input: Record<string, unknown>) {
  const reason = auditReason(input.reason);
  if (!reason) throw new InvoiceInputError('Isi alasan koreksi (maksimal 250 karakter).');
  return invoiceTransaction(async () => {
    const invoice = await findInvoice(id);
    const entry = invoice?.payments?.find(row => row.id === paymentId);
    if (!invoice || !entry) return null;
    if (entry.voided_at) return invoice;
    await statement('UPDATE invoice_payments SET voided_at=?, void_reason=? WHERE invoice_id=? AND id=?')
      .run(new Date().toISOString(), reason, id, paymentId);
    return reconcilePayments(id, invoice.total);
  });
}

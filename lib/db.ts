import { DatabaseSync } from 'node:sqlite';
import fs from 'fs';
import path from 'node:path';
import { mode } from './beta-config';
import { betaDataDir, invoiceWorkspace } from './beta-db';

const DB_PATH = process.env.INVOICE_DB_PATH ?? path.join(process.cwd(), 'db', 'invoice.db');
const databases = new Map<string, DatabaseSync>();

export function getDb(): DatabaseSync {
  let file = DB_PATH;
  if (mode() !== 'local') {
    const id = invoiceWorkspace();
    const dir = betaDataDir();
    if (mode() !== 'beta' || !id || !dir) throw new Error('Invoice workspace required');
    file = path.join(dir, `${id}.db`);
  }
  const open = databases.get(file);
  if (open) return open;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const conn = new DatabaseSync(file);
  conn.exec(`PRAGMA busy_timeout = 5000;`);
  conn.exec(`
    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT NOT NULL UNIQUE,
      client_name TEXT NOT NULL,
      client_email TEXT,
      client_address TEXT,
      issue_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      notes TEXT,
      subtotal REAL NOT NULL DEFAULT 0,
      tax_rate REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      description TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS invoice_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
      paid_date TEXT NOT NULL,
      request_key TEXT,
      UNIQUE (invoice_id, request_key)
    );
    CREATE INDEX IF NOT EXISTS idx_payments_date ON invoice_payments(paid_date, invoice_id);

    CREATE TABLE IF NOT EXISTS invoice_create_requests (
      request_key TEXT NOT NULL PRIMARY KEY,
      request_hash TEXT NOT NULL,
      invoice_id INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoice_recurring_schedules (
      source_id INTEGER PRIMARY KEY REFERENCES invoices(id),
      source_number TEXT NOT NULL,
      client_name TEXT NOT NULL,
      frequency TEXT NOT NULL CHECK (frequency IN ('weekly','monthly')),
      first_date TEXT NOT NULL,
      next_date TEXT NOT NULL,
      due_days INTEGER NOT NULL CHECK (due_days >= 0),
      paused INTEGER NOT NULL DEFAULT 0 CHECK (paused IN (0,1)),
      template TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS invoice_recurring_runs (
      source_id INTEGER NOT NULL REFERENCES invoice_recurring_schedules(source_id),
      occurrence_date TEXT NOT NULL,
      invoice_id INTEGER NOT NULL UNIQUE,
      PRIMARY KEY (source_id, occurrence_date)
    );

    CREATE TABLE IF NOT EXISTS catalog_items (
      id TEXT NOT NULL PRIMARY KEY,
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 240),
      price_minor INTEGER NOT NULL CHECK (typeof(price_minor) = 'integer' AND price_minor BETWEEN 0 AND 99999999999900)
    );
    CREATE INDEX IF NOT EXISTS idx_catalog_name ON catalog_items(name, id);

    CREATE INDEX IF NOT EXISTS idx_invoices_number ON invoices(invoice_number);
    CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
    CREATE INDEX IF NOT EXISTS idx_items_invoice ON invoice_items(invoice_id);
  `);
  conn.exec('BEGIN IMMEDIATE');
  try {
    const columns = conn.prepare('PRAGMA table_info(invoices)').all() as { name: string }[];
    for (const column of ['sender_country_code', 'client_country_code', 'sender_name', 'payment_info', 'sender_address', 'sender_contact', 'sender_logo', 'paid_date', 'revision_of', 'canceled_at', 'cancel_reason', 'price_approved_at', 'price_audit']) {
      if (!columns.some(({ name }) => name === column)) conn.exec(`ALTER TABLE invoices ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
    }
    const paymentColumns = conn.prepare('PRAGMA table_info(invoice_payments)').all() as { name: string }[];
    for (const column of ['voided_at', 'void_reason', 'method', 'reference']) {
      if (!paymentColumns.some(({ name }) => name === column)) conn.exec(`ALTER TABLE invoice_payments ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
    }
    conn.exec('CREATE INDEX IF NOT EXISTS idx_invoices_revision ON invoices(revision_of)');
    conn.exec('COMMIT');
  } catch (error) {
    conn.exec('ROLLBACK');
    throw error;
  }
  databases.set(file, conn);
  return conn;
}

export function generateInvoiceNumber(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
  return `INV-${year}${month}${day}-${random}`;
}

export function formatIDR(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(d);
}
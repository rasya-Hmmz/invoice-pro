import type { InvoiceWithItems } from '../types';
import { calculateInvoice } from './invoice-totals';
import { isCalendarDate } from './invoice-calendar';
import { validCountry } from './invoice-country';
import { isSenderLogo, senderLimits } from './sender-profile';

export class InvoiceInputError extends Error {}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InvoiceInputError('Format data invoice tidak valid.');
  return value as Record<string, unknown>;
}

function text(value: unknown, label: string, max: number, required = false) {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) {
    throw new InvoiceInputError(`${label} ${required ? 'wajib diisi dan ' : ''}maksimal ${max} karakter.`);
  }
  return value.trim();
}

function date(value: unknown, label: string) {
  if (isCalendarDate(value)) return value;
  throw new InvoiceInputError(`${label} tidak valid.`);
}

function decimal(value: unknown, min: number, max: number, scale: number, message: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || Number(value.toFixed(scale)) !== value) {
    throw new InvoiceInputError(message);
  }
  return value;
}

export function readInvoiceInput(value: unknown, previous?: InvoiceWithItems) {
  const data = object(value);
  const country = (key: 'sender_country_code' | 'client_country_code', label: string) => {
    const code = Object.hasOwn(data, key) ? data[key] : previous?.[key] ?? '';
    if (!validCountry(code)) throw new InvoiceInputError(`Kode negara ${label} harus sesuai ISO 3166-1 alpha-2.`);
    return code;
  };
  const sender_country_code = country('sender_country_code', 'pengirim');
  const client_country_code = country('client_country_code', 'pelanggan');
  if (!previous && (Object.hasOwn(data, 'action') || Object.hasOwn(data, 'price_approved_at'))) throw new InvoiceInputError('Persetujuan hanya melalui draf tersimpan.');
  const field = (key: keyof typeof senderLimits | 'client_name' | 'client_email' | 'client_address' | 'notes', label: string, max: number, required = false) =>
    previous && !Object.hasOwn(data, key) ? previous[key] ?? '' : text(Object.hasOwn(data, key) ? data[key] : '', label, max, required);
  const sender_name = field('sender_name', 'Nama pengirim', senderLimits.sender_name);
  const sender_address = field('sender_address', 'Alamat pengirim', senderLimits.sender_address);
  const sender_contact = field('sender_contact', 'Kontak pengirim', senderLimits.sender_contact);
  const sender_logo = Object.hasOwn(data, 'sender_logo') ? data.sender_logo : previous?.sender_logo ?? '';
  if (sender_logo !== '' && !isSenderLogo(sender_logo)) throw new InvoiceInputError('Logo pengirim tidak valid. Pilih ulang gambar logo.');
  const client_name = field('client_name', 'Nama pelanggan', 160, true);
  const client_email = field('client_email', 'Email pelanggan', 254);
  if (Object.hasOwn(data, 'client_email') && client_email && !/^[^\s@]+@[^\s@]+$/.test(client_email)) throw new InvoiceInputError('Email pelanggan tidak valid.');
  const client_address = field('client_address', 'Alamat pelanggan', 1000);
  const notes = field('notes', 'Catatan', 4000);
  const payment_info = field('payment_info', 'Informasi pembayaran', 1000);
  const datesChanged = !previous || Object.hasOwn(data, 'issue_date') || Object.hasOwn(data, 'due_date');
  const issue_date = previous && !Object.hasOwn(data, 'issue_date') ? previous.issue_date : date(data.issue_date, 'Tanggal terbit');
  const due_date = previous && !Object.hasOwn(data, 'due_date') ? previous.due_date : date(data.due_date, 'Jatuh tempo');
  if (datesChanged && due_date < issue_date) throw new InvoiceInputError('Jatuh tempo tidak boleh sebelum tanggal terbit.');
  const status = Object.hasOwn(data, 'status') ? data.status : previous?.status ?? 'draft';
  if (status !== 'draft' && status !== 'sent' && status !== 'paid') throw new InvoiceInputError('Status invoice tidak valid.');
  const suppliedDate = Object.hasOwn(data, 'paid_date') ? data.paid_date : '';
  if (status !== 'paid' && suppliedDate !== '') throw new InvoiceInputError('Tanggal pembayaran hanya untuk invoice lunas.');
  const paid_date = status !== 'paid' ? '' : Object.hasOwn(data, 'paid_date')
    ? (suppliedDate === '' ? '' : date(suppliedDate, 'Tanggal pembayaran')) : previous?.paid_date ?? '';
  const taxChanged = Object.hasOwn(data, 'tax_rate');
  const tax_rate = taxChanged ? decimal(data.tax_rate, 0, 1, 4, 'Pajak harus antara 0 dan 100%.') : previous?.tax_rate ?? 0;
  const replaceItems = !previous || Object.hasOwn(data, 'items');
  let items = previous?.items ?? [];
  if (replaceItems) {
    if (!Array.isArray(data.items) || data.items.length < 1 || data.items.length > 100) throw new InvoiceInputError('Isi 1 sampai 100 barang atau jasa.');
    items = data.items.map((entry, index) => {
      const row = object(entry);
      return {
        description: text(row.description, `Deskripsi item ${index + 1}`, 240, true),
        quantity: decimal(row.quantity, 0.01, 1000000, 2, `Jumlah item ${index + 1} tidak valid.`),
        unit_price: decimal(row.unit_price, 0, 999999999999, 2, `Harga item ${index + 1} tidak valid.`),
      };
    });
  }
  const totals = !previous || replaceItems || taxChanged ? calculateInvoice(items, tax_rate) : { ...previous, withinLimit: true };
  if (!totals.withinLimit) throw new InvoiceInputError('Total invoice melebihi batas yang bisa disimpan.');
  return { sender_country_code, client_country_code, sender_name, sender_address, sender_contact, sender_logo, payment_info, client_name, client_email, client_address, notes, issue_date, due_date, paid_date, status, tax_rate, replaceItems,
    subtotal: totals.subtotal, tax_amount: totals.tax_amount, total: totals.total, items: totals.items };
}

export async function parseInvoiceBody(request: Request) {
  try { return object(await request.json()); }
  catch { throw new InvoiceInputError('Format data invoice tidak valid.'); }
}

export function invoiceId(token: string) {
  const id = Number(token);
  if (!/^[1-9]\d*$/.test(token) || !Number.isSafeInteger(id)) throw new InvoiceInputError('Nomor data invoice tidak valid.');
  return id;
}

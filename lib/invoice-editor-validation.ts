import { validCountry } from './invoice-country';

const requiredMessages: Record<string, string> = {
  client_name: 'Isi nama pelanggan.',
  issue_date: 'Pilih tanggal terbit.',
  due_date: 'Pilih tanggal jatuh tempo.',
  description: 'Isi deskripsi item.',
  quantity: 'Isi jumlah item.',
  unit_price: 'Isi harga satuan.',
};

type FieldValidity = Partial<Pick<ValidityState, 'badInput' | 'valueMissing' | 'typeMismatch' | 'rangeUnderflow' | 'rangeOverflow' | 'stepMismatch' | 'tooLong'>>;

export function editorFieldError(name: string, value: string, validity: FieldValidity) {
  const field = name.split('.').at(-1) ?? name;
  if ((field === 'sender_country_code' || field === 'client_country_code') && !validCountry(value)) return 'Masukkan kode negara ISO 3166-1 alpha-2, misalnya ID atau SG.';
  if (validity.badInput) return field.endsWith('_date') ? 'Masukkan tanggal yang valid.' : 'Masukkan angka yang valid.';
  if (Object.hasOwn(requiredMessages, field) && (validity.valueMissing || !value.trim())) return requiredMessages[field];
  if (validity.tooLong) return 'Isian terlalu panjang. Persingkat teks ini.';
  if (field === 'client_email' && validity.typeMismatch) return 'Masukkan email seperti nama@contoh.com.';
  if (field === 'due_date' && validity.rangeUnderflow) return 'Jatuh tempo tidak boleh sebelum tanggal terbit.';
  if (validity.rangeUnderflow || validity.rangeOverflow) {
    if (field === 'quantity') return 'Jumlah harus antara 0,01 dan 1.000.000.';
    if (field === 'unit_price') return 'Harga harus antara Rp0 dan Rp999.999.999.999.';
    if (field === 'tax') return 'Pajak harus antara 0% dan 100%.';
  }
  if (validity.stepMismatch) return 'Gunakan maksimal 2 angka desimal.';
  return '';
}

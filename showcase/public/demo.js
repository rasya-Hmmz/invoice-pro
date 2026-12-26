import { whatsappNumber } from './contact.js';

const money = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
export const asRupiah = amount => money.format(amount);
export function calculate(qty, price) {
  return Number.isSafeInteger(qty) && qty >= 1 && qty <= 1000 && Number.isSafeInteger(price) && price >= 1 && price <= 1000000000 ? qty * price : null;
}
export function paymentStatus(total, paid) {
  if (!Number.isSafeInteger(total) || total < 1 || !Number.isSafeInteger(paid) || paid < 0 || paid > total) return null;
  return { paid, due: total - paid, label: paid === 0 ? 'Belum dibayar' : paid === total ? 'Lunas' : 'Dibayar sebagian' };
}
export function whatsappLink(number) {
  return typeof number === 'string' && /^[1-9]\d{7,14}$/.test(number) ? `https://wa.me/${number}?text=${encodeURIComponent('Halo, saya sudah mencoba demo Invoice Pro dan ingin diskusi kebutuhan invoice bisnis saya.')}` : null;
}
if (typeof document !== 'undefined') {
  const get = id => document.getElementById(id);
  const invoice = get('invoice-form'), payment = get('payment-form');
  const text = (id, value) => { get(id).textContent = value; };
  const error = (id, message = '') => { text(id, message); get(id).hidden = !message; };
  let total, paid;
  function renderBalance() {
    const next = paymentStatus(total, paid);
    text('out-paid', asRupiah(next.paid)); text('out-due', asRupiah(next.due)); text('status', next.label);
    get('status').className = `status${paid === total ? ' settled' : paid > 0 ? ' partial' : ''}`;
  }
  function renderInvoice() {
    const qty = get('qty').valueAsNumber, price = get('price').valueAsNumber, next = calculate(qty, price);
    const client = get('client').value.trim(), service = get('service').value.trim();
    if (!client || !service || next === null) {
      error('invoice-error', 'Isi nama, deskripsi, jumlah, dan harga yang valid.');
      if (!client) get('client').focus(); else if (!service) get('service').focus();
      return false;
    }
    error('invoice-error'); error('payment-error'); get('payment').removeAttribute('aria-invalid');
    total = next; paid = 0;
    text('out-client', client); text('out-service', service); text('out-rate', `${qty} × ${asRupiah(price)}`);
    text('out-amount', asRupiah(total)); text('out-total', asRupiah(total)); renderBalance();
    return true;
  }
  invoice.addEventListener('submit', e => {
    e.preventDefault();
    if (renderInvoice()) text('event', 'Invoice diperbarui. Pembayaran contoh direset.');
  });
  payment.addEventListener('submit', e => {
    e.preventDefault();
    const field = get('payment'), amount = field.valueAsNumber;
    if (!paymentStatus(total, paid + amount)) {
      error('payment-error', paid === total ? 'Invoice ini sudah lunas.' : `Maksimal ${asRupiah(total - paid)}, sesuai sisa tagihan.`);
      field.setAttribute('aria-invalid', 'true'); field.focus(); return;
    }
    paid += amount; renderBalance(); field.value = ''; error('payment-error'); field.removeAttribute('aria-invalid');
    text('event', `Pembayaran ${asRupiah(amount)} dicatat. ${paymentStatus(total, paid).label}.`);
  });
  get('payment').addEventListener('input', () => { error('payment-error'); get('payment').removeAttribute('aria-invalid'); });
  get('reset').addEventListener('click', () => { invoice.reset(); payment.reset(); renderInvoice(); text('event', 'Demo dikembalikan ke data contoh.'); });
  get('print').addEventListener('click', () => window.print());
  renderInvoice();
  for (const id of ['generate','record','reset','print']) get(id).disabled = false;
  const link = whatsappLink(whatsappNumber);
  if (link) { get('whatsapp').href = link; get('whatsapp').hidden = false; get('contact-unavailable').hidden = true; }
}

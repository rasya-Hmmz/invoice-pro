import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

let address;
const servers = [];
async function startIsolated() {
  const directory = await mkdtemp(path.join(process.env.TMPDIR || tmpdir(), 'invoice-test-'));
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '0'], {
    env: { ...process.env, INVOICE_MODE: 'local', INVOICE_DB_PATH: path.join(directory, 'test.db') },
  });
  servers.push({ server, directory });
  return new Promise((resolve, reject) => {
    let log = '';
    const timer = setTimeout(() => reject(new Error(`Server gagal siap: ${log}`)), 20000);
    server.once('error', error => { clearTimeout(timer); reject(error); });
    server.once('exit', code => { clearTimeout(timer); reject(new Error(`Server berhenti (${code}): ${log}`)); });
    const collect = data => {
      log += data;
      const match = log.match(/http:\/\/127\.0\.0\.1:[1-9]\d*/);
      if (match && log.includes('Ready')) { clearTimeout(timer); resolve(match[0]); }
    };
    server.stdout.on('data', collect);
    server.stderr.on('data', collect);
  });
}
before(async () => { address = await startIsolated(); });
after(async () => {
  for (const { server, directory } of servers) {
    if (server.pid && server.exitCode === null && !server.signalCode) {
      const closed = new Promise(resolve => server.once('close', resolve));
      server.kill();
      await closed;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

const payload = {
  client_name: 'Klien uji', sender_name: 'Studio uji', issue_date: '2026-12-06', due_date: '2026-12-20', tax_rate: 0.1,
  items: [{ description: 'Desain', quantity: 1.23, unit_price: 0.13 }],
};
async function request(method, id, body, root = address) {
  const response = await fetch(`${root}/api/invoices${id === undefined ? '' : `/${id}`}`, {
    method, headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: response.status, data: await response.json(), version: response.headers.get('Invoice-Edit-Version') };
}

test('mode lokal tidak dapat menyetujui harga', async () => {
  const {id} = (await request('POST', undefined, payload)).data;
  const {version} = await request('GET', id);
  const result = await fetch(`${address}/api/invoices/${id}`, { method:'PATCH', headers:{'Content-Type':'application/json','If-Invoice-Version':version}, body:JSON.stringify({action:'approve_price'}) });
  assert.equal(result.status,403);
  assert.equal((await request('GET',id)).version,version);
});

test('beranda langsung menunjukkan daftar dan aksi membuat invoice', async () => {
  const response = await fetch(address + '/ruang-kerja');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<h1[^>]*>Daftar invoice<\/h1>/);
  assert.match(html, /aria-label="Status invoice"/);
  assert.match(html, /href="\/invoices\/new"/);
  assert.match(html, /Batas unggah: 20 MB per file/);
  assert.match(html, /Jadwal berulang, riwayat periode, profil bisnis, katalog, dan draf belum tersimpan tidak ikut/);
});

test('navigasi editor tanpa katalog tetap menyediakan bantuan', async () => {
  const html = await (await fetch(address + '/invoices/new')).text();
  const nav = html.match(/<nav[^>]*aria-label="Navigasi ruang kerja"[^>]*>(.*?)<\/nav>/)?.[1];
  assert.ok(nav, 'Navigasi ruang kerja');
  assert.match(html, /<button(?=[^>]*aria-controls="workspace-navigation")(?=[^>]*aria-expanded="false")[^>]*>.*?Menu<\/button>/);
  assert.match(html, /<nav(?=[^>]*id="workspace-navigation")(?=[^>]*aria-label="Navigasi ruang kerja")[^>]*>/);
  assert.doesNotMatch(nav, /katalog/i);
  for (const path of ['/ruang-kerja', '/profil-bisnis', '/bantuan']) assert.ok(nav.includes(`href="${path}"`), path);
});

test('halaman yang tidak ditemukan memberi jalan kembali ke beranda', async () => {
  const response = await fetch(address + '/halaman-yang-tidak-ada');
  assert.equal(response.status, 404);
  const html = await response.text();
  assert.match(html, /<h1[^>]*>Halaman tidak ditemukan<\/h1>/);
  assert.match(html, /Kembali ke beranda/);
});

test('form baru memuat bilah HP dengan aksi simpan yang terhubung ke form', async () => {
  const response = await fetch(`${address}/invoices/new`);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<header[^>]*class="workspace-heading"[^>]*aria-labelledby="workspace-page-title"/);
  assert.match(html, /<h1[^>]*id="workspace-page-title"[^>]*>Buat invoice<\/h1>/);
  assert.match(html, /<form[^>]+id="invoice-editor-form"/);
  assert.match(html, /class="mobile-editor-bar"/);
  assert.match(html, /<button[^>]+type="submit"[^>]+form="invoice-editor-form"/);
  assert.match(html, />Pratinjau<\/button>/);
});

test('tagihan dibulatkan per item dan pajak konsisten saat dibaca ulang', async () => {
  const created = await request('POST', undefined, payload);
  assert.equal(created.status, 201);
  const { data } = await request('GET', created.data.id);
  assert.equal(data.items[0].amount, 0.16);
  assert.equal(data.subtotal, 0.16);
  assert.equal(data.tax_amount, 0.02);
  assert.equal(data.total, 0.18);
});

test('tanggal mustahil, urutan tanggal terbalik, dan item kosong ditolak', async () => {
  for (const changes of [{ issue_date: '2026-02-30' }, { due_date: '2026-12-01' }, { items: [] }, { items: [{ description: 'Layanan', quantity: -1, unit_price: 20 }] }]) {
    const result = await request('POST', undefined, { ...payload, ...changes });
    assert.equal(result.status, 400, JSON.stringify(changes));
  }
});

test('dua editor dengan versi yang sama tidak bisa saling menimpa item', async () => {
  const created = await request('POST', undefined, payload);
  const id = created.data.id;
  const loaded = await request('GET', id);
  assert.match(loaded.version, /^[a-f0-9]{64}$/);
  async function edit(description, version) {
    const response = await fetch(`${address}/api/invoices/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', 'If-Invoice-Version': version },
      body: JSON.stringify({ items: [{ ...payload.items[0], description }] }),
    });
    return { status: response.status, data: await response.json(), version: response.headers.get('Invoice-Edit-Version'), description };
  }
  const outcomes = await Promise.all([edit('Editor A', loaded.version), edit('Editor B', loaded.version)]);
  assert.deepEqual(outcomes.map(result => result.status).sort(), [200, 409]);
  const winner = outcomes.find(result => result.status === 200);
  const loser = outcomes.find(result => result.status === 409);
  assert.equal(loser.data.code, 'invoice_edit_conflict');
  const latest = await request('GET', id);
  assert.equal(latest.data.items[0].description, winner.description);
  assert.notEqual(latest.version, loaded.version);
  assert.equal(winner.version, latest.version);
  assert.equal((await edit('Versi tidak sah', '')).status, 400);
  assert.equal((await request('GET', id)).data.items[0].description, winner.description);
  assert.equal((await edit(loser.description, latest.version)).status, 200);
});

test('mengubah status tidak menulis ulang item; edit invalid tidak mengubah invoice', async () => {
  const created = await request('POST', undefined, payload);
  const updated = await request('PATCH', created.data.id, { status: 'sent' });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.status, 'sent');
  assert.equal(updated.data.items[0].id, created.data.items[0].id);
  assert.equal(updated.data.total, created.data.total);
  assert.equal((await request('PATCH', created.data.id, { items: [] })).status, 400);
  const { data } = await request('GET', created.data.id);
  assert.equal(data.items.length, 1);
  assert.equal(data.total, created.data.total);
});

test('pencatatan lunas menyimpan tanggal tanpa mengubah item dan total', async () => {
  const created = await request('POST', undefined, { ...payload, status: 'sent' });
  const id = created.data.id;
  const response = await payment(id, created.data.total, '2026-12-06');
  assert.equal(response.status, 201);
  const paid = await response.json();
  assert.equal(paid.paid_date, '2026-12-06');
  const read = (await request('GET', id)).data;
  assert.equal(read.paid_date, paid.paid_date);
  assert.equal(read.status, 'paid');
  assert.deepEqual(read.items, created.data.items);
  assert.equal(read.total, created.data.total);
  const updated = await request('PATCH', id, { notes: 'Catatan baru' });
  assert.equal(updated.status, 400);
  assert.equal((await request('PATCH', id, { status: 'sent' })).status, 400);
});

test('tanggal pembayaran salah atau diberikan saat belum lunas ditolak', async () => {
  const created = await request('POST', undefined, { ...payload, status: 'sent' });
  const id = created.data.id;
  for (const invalid of [{ status: 'paid', paid_date: '2026-02-30' }, { paid_date: '2026-12-06' }]) {
    assert.equal((await request('PATCH', id, invalid)).status, 400);
  }
  assert.equal((await request('GET', id)).data.status, 'sent');
});

test('saran klien hanya memuat kontak terbaru dari invoice tersimpan', async () => {
  const save = async (client_name, client_email, client_address) => {
    const created = await request('POST', undefined, { ...payload, client_name, client_email, client_address });
    assert.equal(created.status, 201);
  };
  await save('Studio Élan', 'halo@example.com', 'Alamat lama');
  await save('Studio Élan', 'cabang@example.com', 'Alamat cabang');
  await save('studio Élan', 'HALO@example.com', 'Alamat baru');
  await save('Klien lain', '', 'Bukan hasil');
  const response = await fetch(`${address}/api/clients/suggestions?q=ELAN`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), [
    { client_name: 'studio Élan', client_email: 'HALO@example.com', client_address: 'Alamat baru' },
    { client_name: 'Studio Élan', client_email: 'cabang@example.com', client_address: 'Alamat cabang' },
  ]);
  for (const query of ['', 'h', 'tidak-ditemukan']) {
    const result = await fetch(`${address}/api/clients/suggestions?q=${query}`);
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), []);
  }
});

test('rekap terbit dan pembayaran memakai bulan yang berbeda dan mengecualikan draf', async () => {
  const save = async (client_name, status, date = '') => {
    const result = await request('POST', undefined, { ...payload, issue_date: '2027-01-31', due_date: '2027-02-14', client_name, status, paid_date: date });
    assert.equal(result.status, 201);
    return result.data.invoice_number;
  };
  const crossMonth = await save('Réka, "Cabang A"', 'paid', '2027-02-01');
  const draft = await save('Draf jangan diekspor', 'draft');
  const undated = await save('Lunas lama tanpa tanggal', 'paid');
  const unpaid = await save('Belum dibayar', 'sent');
  const report = async (kind, month) => {
    const response = await fetch(`${address}/api/invoices/report?kind=${kind}&month=${month}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/csv/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(response.headers.get('content-disposition'), /attachment; filename="rekap-(invoice-terbit|pembayaran-masuk)-\d{4}-\d{2}\.csv"/);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 3)], [239, 187, 191]);
    return { text: new TextDecoder().decode(bytes), count: response.headers.get('x-report-rows') };
  };
  const issued = await report('issued', '2027-01');
  assert.equal(issued.count, '3');
  assert.ok([crossMonth, undated, unpaid].every(number => issued.text.includes(number)));
  assert.ok(!issued.text.includes(draft));
  assert.ok(issued.text.includes('"Réka, ""Cabang A"""'));
  const paid = await report('paid', '2027-02');
  assert.equal(paid.count, '1');
  assert.ok(paid.text.includes(crossMonth) && paid.text.includes('2027-02-01'));
  assert.ok([draft, undated, unpaid].every(number => !paid.text.includes(number)));
  assert.equal((await report('paid', '2027-01')).count, '0');
  assert.equal((await report('issued', '2027-02')).count, '0');
});

test('rekap menolak bulan atau jenis tidak valid', async () => {
  for (const params of ['kind=paid&month=2027-00', 'kind=paid&month=2027-13', 'kind=paid&month=2027-1', 'kind=all&month=2027-01', 'month=2027-01', 'kind=issued']) {
    assert.equal((await fetch(`${address}/api/invoices/report?${params}`)).status, 400);
  }
});

test('rekap mengekspor nama seperti rumus sebagai teks dan nominal sebagai angka', async () => {
  const created = await request('POST', undefined, { ...payload, issue_date: '2027-03-01', due_date: '2027-03-14', status: 'sent', client_name: '+Klien contoh' });
  assert.equal(created.status, 201);
  const response = await fetch(`${address}/api/invoices/report?kind=issued&month=2027-03`);
  assert.equal(response.status, 200);
  const csv = await response.text();
  assert.ok(csv.includes(`"'+Klien contoh"`));
  assert.match(csv, /,0\.16,0\.02,0\.18\r\n/);
});

async function payment(id, amount, paid_date, request_key, details = {}) {
  return fetch(`${address}/api/invoices/${id}/payments`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount, paid_date, request_key, ...details }),
  });
}
const installmentsFixture = { ...payload, status: 'sent', tax_rate: 0, issue_date: '2028-01-01', due_date: '2028-01-15',
  items: [{ description: 'Pekerjaan QA', quantity: 1, unit_price: 5000000 }] };

test('cicilan mengurangi sisa dan lunas tepat setelah pembayaran terakhir', async () => {
  const created = (await request('POST', undefined, installmentsFixture)).data;
  const first = await payment(created.id, 2000000, '2028-01-03', 'qa-payment-1');
  assert.equal(first.status, 201);
  const partial = await first.json();
  assert.equal(partial.status, 'sent');
  assert.equal(partial.amount_paid, 2000000);
  assert.equal(partial.balance_due, 3000000);
  assert.equal(partial.payments.length, 1);
  assert.equal((await payment(created.id, 2000000, '2028-01-03', 'qa-payment-1')).status, 201);
  for (const details of [{ method: 'Tunai' }, { reference: 'QA-1' }]) {
    assert.equal((await payment(created.id, 2000000, '2028-01-03', 'qa-payment-1', details)).status, 400);
  }
  assert.equal((await payment(created.id, 3000000.01, '2028-02-03')).status, 400);
  assert.equal((await payment(created.id, 0, '2028-01-04')).status, 400);
  assert.equal((await payment(created.id, 10000, '2028-02-30')).status, 400);
  assert.equal((await request('PATCH', created.id, { status: 'paid' })).status, 400);
  assert.equal((await request('PATCH', created.id, { items: [{ description: 'Salah', quantity: 1, unit_price: 1000000 }] })).status, 400);
  const entry = (await request('GET')).data.find(row => row.id === created.id);
  assert.equal(entry.balance_due, 3000000);
  const last = await payment(created.id, 3000000, '2028-02-03');
  assert.equal(last.status, 201);
  const full = await last.json();
  assert.equal(full.status, 'paid');
  assert.equal(full.balance_due, 0);
  assert.equal(full.paid_date, '2028-02-03');
  assert.equal(full.payments.length, 2);
  assert.deepEqual(full.items, created.items);
  assert.equal(full.total, created.total);
  const removed = await fetch(`${address}/api/invoices/${created.id}/payments/${full.payments.find(p => p.amount === 3000000).id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'Salah catat' }) });
  assert.equal(removed.status, 200);
  const reopened = await removed.json();
  assert.equal(reopened.status, 'sent');
  assert.equal(reopened.balance_due, 3000000);
});

test('rekap dan cadangan mempertahankan setiap pembayaran di bulan aslinya', async () => {
  const created = (await request('POST', undefined, { ...installmentsFixture, issue_date: '2029-01-01', due_date: '2029-02-10' })).data;
  for (const [amount, date] of [[2000000, '2029-01-10'], [1000000, '2029-01-25'], [2000000, '2029-02-03']]) {
    assert.equal((await payment(created.id, amount, date)).status, 201);
  }
  const archive = await (await fetch(`${address}/api/invoices/backup`)).json();
  const item = archive.invoices.find(i => i.invoice_number === created.invoice_number);
  assert.equal(item.payments.length, 3);
  const root = await startIsolated();
  const restore = await fetch(`${root}/api/invoices/backup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...archive, invoices: [item] }) });
  assert.equal(restore.status, 200);
  assert.equal((await restore.json()).restored, 1);
  for (const [month, count, expected] of [['2029-01', '2', /2000000\.00\r\n.*1000000\.00\r\n/s], ['2029-02', '1', /2000000\.00\r\n/]]) {
    const report = await fetch(`${root}/api/invoices/report?kind=paid&month=${month}`);
    assert.equal(report.headers.get('x-report-rows'), count);
    const csv = await report.text();
    assert.match(csv, expected);
    assert.doesNotMatch(csv, /5000000\.00/);
  }
});

test('revisi meminta alasan harga sebelum mengubah rincian', async () => {
  const source = (await request('POST', undefined, { ...payload, status: 'sent' })).data;
  const revision = (await request('POST', `${source.id}/revision`)).data;
  const items = [{ ...payload.items[0], unit_price: 5 }];
  for (const reason of [undefined, '   ', '...', 'x', 'a'.repeat(251)]) {
    assert.equal((await request('PATCH', revision.id, { items, reason })).status, 400);
  }
  assert.equal((await request('GET', revision.id)).data.total, source.total);
  assert.equal((await request('PATCH', revision.id, { notes: 'Catatan' })).status, 200);
  assert.equal((await request('PATCH', revision.id, { items, reason: 'Tarif baru sesuai kontrak' })).status, 200);
  assert.equal((await request('PATCH', revision.id, { tax_rate: 0.2 })).status, 400);
  assert.equal((await request('PATCH', revision.id, { tax_rate: 0.2, reason: 'Pajak dikoreksi' })).status, 200);
  const saved = (await request('GET', revision.id)).data;
  assert.equal(saved.price_history.length, 2);
  const [first, second] = saved.price_history;
  assert.equal(first.reason, 'Tarif baru sesuai kontrak');
  assert.equal(first.before.items[0].unit_price, source.items[0].unit_price);
  assert.equal(first.after.items[0].unit_price, 5);
  assert.equal(first.before.total, source.total);
  assert.equal(second.after.total, saved.total);
  assert.deepEqual(second.before, first.after);
  assert.equal(new Date(first.at).toISOString(), first.at);
  assert.equal(first.actor, undefined);
  assert.equal((await request('PATCH', revision.id, { price_history: [] })).status, 400);
  const archive = (await request('GET', 'backup')).data;
  const row = archive.invoices.find(i => i.id === revision.id);
  const restore = item => request('POST', 'backup', {...archive, invoices:[item]});
  assert.equal((await restore({...row, price_audit: JSON.stringify({ history: [{...first, actor:'palsu'}] })})).status,400);
  assert.equal((await restore({...row, price_audit:'{}'})).status,400);
  assert.equal((await restore({...row, items:[{...row.items[0],unit_price:999}]})).status,400);
  assert.equal((await restore(row)).status,200);
});

test('invoice terbit terkunci, revisi memakai nomor baru, dan pembatalan menyimpan dokumen asal', async () => {
  const draft = (await request('POST', undefined, payload)).data;
  const sent = await request('PATCH', draft.id, { status: 'sent' });
  assert.equal(sent.status, 200);
  assert.equal((await request('PATCH', draft.id, { client_name: 'Tidak boleh' })).status, 400);
  assert.equal((await fetch(`${address}/api/invoices/${draft.id}`, { method: 'DELETE' })).status, 405);
  assert.equal((await request('PATCH', draft.id, { status: 'archived', reason: 'Uji' })).status, 400);
  const revise = () => fetch(`${address}/api/invoices/${draft.id}/revision`, { method: 'POST' });
  const response = await revise();
  assert.equal(response.status, 201);
  const revision = await response.json();
  assert.equal(revision.status, 'draft');
  assert.equal(revision.revision_of, draft.invoice_number);
  assert.notEqual(revision.invoice_number, draft.invoice_number);
  assert.equal(revision.total, draft.total);
  assert.equal((await request('PATCH', revision.id, { status: 'sent' })).status, 400);
  assert.equal((await request('PATCH', draft.id, { status: 'canceled' })).status, 400);
  const canceled = await request('PATCH', draft.id, { status: 'canceled', reason: 'Salah rincian' });
  assert.equal(canceled.status, 200);
  assert.equal(canceled.data.cancel_reason, 'Salah rincian');
  assert.equal(canceled.data.status, 'canceled');
  assert.deepEqual(canceled.data.items, sent.data.items);
  assert.equal(canceled.data.balance_due, 0);
  assert.equal((await request('PATCH', revision.id, { status: 'sent' })).status, 200);
  assert.equal((await revise()).status, 400);
});

test('koreksi pembayaran menyimpan alasan dan riwayat tanpa menghitungnya sebagai pemasukan', async () => {
  const created = (await request('POST', undefined, { ...installmentsFixture, issue_date: '2030-03-01', due_date: '2030-03-31' })).data;
  const receipt = await (await payment(created.id, 2000000, '2030-03-12', undefined, { method: 'Transfer', reference: 'QA-123' })).json();
  const cancel = () => request('PATCH', created.id, { status: 'canceled', reason: 'Salah nominal' });
  assert.equal((await cancel()).status, 400);
  const endpoint = `${address}/api/invoices/${created.id}/payments/${receipt.payments[0].id}`;
  const response = await fetch(endpoint, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'Duplikat pencatatan' }) });
  assert.equal(response.status, 200);
  const fixed = await response.json();
  assert.equal(fixed.payments.length, 1);
  assert.ok(fixed.payments[0].voided_at);
  assert.equal(fixed.payments[0].void_reason, 'Duplikat pencatatan');
  assert.equal(fixed.balance_due, 5000000);
  const report = await fetch(`${address}/api/invoices/report?kind=paid&month=2030-03`);
  assert.equal(report.headers.get('x-report-rows'), '0');
  assert.equal((await cancel()).status, 200);
  const archive = await (await fetch(`${address}/api/invoices/backup`)).json();
  const items = archive.invoices.filter(row => row.invoice_number === created.invoice_number);
  const root = await startIsolated();
  assert.deepEqual((await request('GET', undefined, undefined, root)).data, []);
  const restored = await fetch(`${root}/api/invoices/backup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...archive, invoices: items }) });
  assert.equal(restored.status, 200);
  assert.equal((await restored.json()).restored, 1);
  const index = await request('GET', undefined, undefined, root);
  const snapshot = (await request('GET', index.data[0].id, undefined, root)).data;
  assert.equal(snapshot.status, 'canceled');
  assert.equal(snapshot.cancel_reason, 'Salah nominal');
  assert.equal(snapshot.payments[0].void_reason, 'Duplikat pencatatan');
  assert.equal(snapshot.payments[0].method, 'Transfer');
  assert.equal(snapshot.payments[0].reference, 'QA-123');
  assert.equal(snapshot.balance_due, 0);
});

test('JSON rusak menghasilkan pesan validasi, bukan error server', async () => {
  assert.equal((await request('POST', undefined, '{')).status, 400);
});

test('instruksi pembayaran tersimpan terpisah dari catatan', async () => {
  const created = await request('POST', undefined, { ...payload, payment_info: 'Transfer ke rekening bisnis', notes: 'Catatan proyek' });
  assert.equal(created.status, 201);
  const record = (await request('GET', created.data.id)).data;
  assert.equal(record.payment_info, 'Transfer ke rekening bisnis');
  assert.equal(record.notes, 'Catatan proyek');
  const updated = await request('PATCH', record.id, { payment_info: 'Rekening baru' });
  assert.equal(updated.data.payment_info, 'Rekening baru');
  assert.equal(updated.data.notes, 'Catatan proyek');
});

const testLogo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGNQAAMGCAUACo4BgWTJSdcAAAAASUVORK5CYII=';
const senderProfile = { sender_address: 'Jl. Profil 12\nJakarta', sender_contact: 'halo@example.com · 021 0000', sender_logo: testLogo };

test('identitas pengirim tersimpan pada invoice tanpa mengirim logo di daftar', async () => {
  const created = await request('POST', undefined, { ...payload, ...senderProfile });
  assert.equal(created.status, 201);
  const record = (await request('GET', created.data.id)).data;
  for (const [field, value] of Object.entries(senderProfile)) assert.equal(record[field], value);
  const listEntry = (await request('GET')).data.find(row => row.id === record.id);
  assert.ok(listEntry);
  assert.equal(listEntry.sender_logo, undefined);
  const updated = await request('PATCH', record.id, { status: 'sent' });
  assert.equal(updated.status, 200);
  for (const [field, value] of Object.entries(senderProfile)) assert.equal(updated.data[field], value);
});

test('logo non-PNG atau berukuran berlebihan ditolak tanpa mengubah invoice', async () => {
  const created = await request('POST', undefined, { ...payload, ...senderProfile });
  assert.equal(created.status, 201);
  for (const invalid of ['https://example.com/logo.png', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,AAAA', 'data:image/png;base64,' + 'AAAA'.repeat(35000)]) {
    assert.equal((await request('PATCH', created.data.id, { sender_logo: invalid })).status, 400);
  }
  assert.equal((await request('GET', created.data.id)).data.sender_logo, testLogo);
  assert.equal((await request('PATCH', created.data.id, { sender_logo: '' })).data.sender_logo, '');
});

test('backup memulihkan invoice yang hilang dan tidak menimpa nomor yang sudah ada', async () => {
  const added = await request('POST', undefined, { ...payload, payment_info: 'Bank uji', ...senderProfile });
  const id = added.data.id;
  const backupResponse = await fetch(`${address}/api/invoices/backup`);
  assert.equal(backupResponse.status, 200);
  assert.match(backupResponse.headers.get('content-disposition') ?? '', /attachment/);
  const backup = await backupResponse.json();
  const archived = backup.invoices.find(row => row.invoice_number === added.data.invoice_number);
  assert.equal(archived.payment_info, 'Bank uji');
  const restore = () => fetch(`${address}/api/invoices/backup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(backup),
  });
  await request('PATCH', id, { client_name: 'Nama paling baru' });
  const first = await restore();
  assert.equal(first.status, 200);
  assert.equal((await first.json()).restored, 0);
  assert.equal((await request('GET', id)).data.client_name, 'Nama paling baru');
  const target = await startIsolated();
  const second = await fetch(`${target}/api/invoices/backup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...backup, invoices: [archived] }),
  });
  assert.equal(second.status, 200);
  assert.equal((await second.json()).restored, 1);
  const survivor = (await request('GET', undefined, undefined, target)).data.find(row => row.invoice_number === added.data.invoice_number);
  const recovered = (await request('GET', survivor.id, undefined, target)).data;
  assert.equal(recovered.items[0].description, 'Desain');
  assert.equal(recovered.total, added.data.total);
  assert.equal(recovered.payment_info, 'Bank uji');
  assert.equal(recovered.status, 'draft');
  for (const [field, value] of Object.entries(senderProfile)) assert.equal(recovered[field], value);
});

test('backup rusak ditolak tanpa menyimpan invoice sebagian', async () => {
  const created = await request('POST', undefined, payload);
  const backupResponse = await fetch(`${address}/api/invoices/backup`);
  assert.equal(backupResponse.status, 200);
  const backup = await backupResponse.json();
  const valid = { ...backup.invoices.find(row => row.invoice_number === created.data.invoice_number), invoice_number: 'INV-IMPORT-VALID' };
  const response = await fetch(`${address}/api/invoices/backup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...backup, invoices: [valid, { invoice_number: 'RUSAK' }] }),
  });
  assert.equal(response.status, 400);
  assert.ok(!(await request('GET')).data.some(row => row.invoice_number === valid.invoice_number));
});

test('arsip draf menyimpan riwayat tanpa masuk laporan terbit', async () => {
  const created = await request('POST', undefined, payload);
  const { id, invoice_number } = created.data;
  assert.equal((await fetch(`${address}/api/invoices/${id}`, { method: 'DELETE' })).status, 405);
  const archive = { status: 'archived', reason: '  Tidak jadi  ' };
  for (const invalid of [{ status: 'archived' }, { ...archive, reason: ' ' }, { ...archive, notes: 'baru' }]) {
    assert.equal((await request('PATCH', id, invalid)).status, 400);
  }
  assert.equal((await request('GET', id)).data.status, 'draft');
  assert.equal((await request('PATCH', id, archive)).status, 200);
  const saved = (await request('GET', id)).data;
  assert.equal(saved.status, 'archived');
  assert.equal(saved.cancel_reason, 'Tidak jadi');
  assert.deepEqual(saved.items, created.data.items);
  for (const change of [archive, { status: 'sent' }, { status: 'draft' }, { notes: 'baru' }]) {
    assert.equal((await request('PATCH', id, change)).status, 400);
  }
  const report = await fetch(`${address}/api/invoices/report?kind=issued&month=2026-12`);
  assert.ok(!(await report.text()).includes(invoice_number));
  const backup = await (await fetch(`${address}/api/invoices/backup`)).json();
  const row = backup.invoices.find(item => item.invoice_number === invoice_number);
  const target = await startIsolated();
  const restore = item => fetch(`${target}/api/invoices/backup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...backup, invoices: [item] }) });
  assert.equal((await restore({ ...row, cancel_reason: '' })).status, 400);
  assert.equal((await restore(row)).status, 200);
  const [restored] = (await request('GET', undefined, undefined, target)).data;
  assert.equal(restored.status, 'archived');
  assert.equal((await request('GET', restored.id, undefined, target)).data.cancel_reason, saved.cancel_reason);
  assert.equal((await request('GET', '1e0')).status, 400);
});

'use client';

import WorkspaceHeading from '@/components/WorkspaceHeading';

import BackLink from '@/components/BackLink';
import { useRef, useState, type FormEvent } from 'react';
import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';
import { formatMoney } from '@/lib/invoice-format';
import { catalogApiPath, catalogNameLimit, catalogPriceInput, parseCatalogPrice, type CatalogItem } from '@/lib/item-catalog';
import { useItemCatalog } from '@/lib/use-item-catalog';
import styles from './catalog.module.css';

const emptyEditor = { id: '', name: '', price: '' };

export default function CatalogPage() {
  const { request } = useInvoiceWorkspace();
  const { catalog, reload } = useItemCatalog();
  const [form, setForm] = useState(emptyEditor);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const locked = busy || catalog.kind !== 'ready';

  async function mutate(method: 'POST' | 'PUT' | 'DELETE', id: string) {
    if (locked || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const response = await request(id ? `${catalogApiPath}/${id}` : catalogApiPath, {
        method,
        ...(method === 'DELETE' ? {} : {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: form.name, price: form.price }),
        }),
      });
      if (!response.ok) {
        if (response.status === 400 || response.status === 404) {
          const body = await response.json();
          setMessage({ text: body.error, error: true });
          if (response.status === 404) { if (id === form.id) setForm(emptyEditor); reload(); }
          return;
        }
        throw new Error('Catalog mutation failed');
      }
      if (method !== 'DELETE' || id === form.id) setForm(emptyEditor);
      setMessage({ text: method === 'DELETE' ? 'Item dihapus.' : 'Item disimpan.' });
      reload();
    } catch {
      setMessage({ text: 'Perubahan katalog belum berhasil. Coba lagi.', error: true });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.name.trim()) {
      setMessage({ text: 'Isi nama barang atau jasa.', error: true });
      nameInput.current?.focus();
      return;
    }
    if (parseCatalogPrice(form.price) === null) {
      setMessage({ text: 'Masukkan harga tanpa pemisah ribuan dan maksimal 2 angka desimal.', error: true });
      return;
    }
    void mutate(form.id ? 'PUT' : 'POST', form.id);
  }

  function edit(item: CatalogItem) {
    setForm({ id: item.id, name: item.name, price: catalogPriceInput(item.price_minor) });
    setMessage(null);
    nameInput.current?.focus();
  }

  return <main className={`invoice-workspace ${styles.workspace}`}>
    <BackLink href="/ruang-kerja" destination="daftar invoice" scroll={false} />
    <WorkspaceHeading section="Pengaturan bisnis" title="Katalog item" description="Simpan barang atau jasa yang sering ditagih. Harga tetap bisa diubah di setiap invoice." />
    <form className="invoice-form invoice-section" onSubmit={save}>
      <div className="editor-section-heading"><h2>{form.id ? 'Edit item' : 'Tambah item'}</h2></div>
      <div className="invoice-fields">
        <label>Nama barang atau jasa <input ref={nameInput} required maxLength={catalogNameLimit} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} disabled={locked} /></label>
        <label>Harga satuan (Rp) <input required inputMode="decimal" maxLength={15} placeholder="Contoh: 150000 atau 150000,50" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} disabled={locked} /></label>
      </div>
      <div className={`document-actions ${styles.formActions}`}>
        <button type="submit" className="invoice-button primary" disabled={locked}>{busy ? 'Memproses…' : form.id ? 'Simpan perubahan' : 'Tambah ke katalog'}</button>
        {form.id && <button type="button" className="invoice-button" disabled={busy} onClick={() => { setForm(emptyEditor); setMessage(null); }}>Batal edit</button>}
      </div>
    </form>
    {message && <p className={message.error ? 'invoice-error' : styles.note} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    <section className={`invoice-section ${styles.list}`} aria-labelledby="catalog-heading">
      <div className="editor-section-heading"><h2 id="catalog-heading">Daftar item</h2></div>
      {catalog.kind === 'loading' ? <p className={styles.note} role="status">Memuat katalog…</p>
        : catalog.kind === 'error' ? <div className="document-actions"><p role="alert">Katalog belum bisa dimuat.</p><button type="button" className="invoice-button" onClick={reload}>Coba lagi</button></div>
        : catalog.items.length === 0 ? <p className={styles.note}>Belum ada item. Tambahkan barang atau jasa menggunakan formulir di atas.</p>
        : <ul>{catalog.items.map(item => <li className={styles.row} key={item.id}>
          <div className={styles.item}><strong>{item.name}</strong><p className={styles.note}>{formatMoney(item.price_minor / 100)}</p></div>
          <div className="document-actions">
            <button type="button" className="invoice-button" aria-label={`Edit ${item.name}`} disabled={busy} onClick={() => edit(item)}>Edit</button>
            <button type="button" className="invoice-button danger" aria-label={`Hapus ${item.name}`} disabled={busy} onClick={() => {
              if (window.confirm(`Hapus “${item.name}” dari katalog? Invoice yang sudah tersimpan tidak berubah.`)) void mutate('DELETE', item.id);
            }}>Hapus</button>
          </div>
        </li>)}</ul>}
    </section>
  </main>;
}

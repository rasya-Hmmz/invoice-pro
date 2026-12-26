'use client';

import { useRef, useState } from 'react';
import { isSenderLogo, logoEdge } from '@/lib/sender-profile';
import SenderLogo from './SenderLogo';

async function normalizeLogo(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Pilih gambar PNG, JPG, atau WebP.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran file maksimal 5 MB.');
  let image: ImageBitmap;
  try { image = await createImageBitmap(file); }
  catch { throw new Error('Gambar tidak bisa dibaca. Pilih file lain.'); }
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Browser tidak bisa memproses gambar.');
    for (const scale of [1, .75, .55, .4]) {
      const factor = Math.min(1, logoEdge * scale / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * factor));
      canvas.height = Math.max(1, Math.round(image.height * factor));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const logo = canvas.toDataURL('image/png');
      if (isSenderLogo(logo)) return logo;
    }
    throw new Error('Logo terlalu rumit untuk diperkecil. Pilih gambar lain.');
  } finally { image.close(); }
}

export default function LogoPicker({ value, onChange, onBusy, disabled }: { value: string; onChange: (logo: string) => void; onBusy: (busy: boolean) => void; disabled?: boolean }) {
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [processing, setProcessing] = useState(false);

  async function pick(file: File) {
    if (busy.current) return;
    busy.current = true;
    setProcessing(true);
    onBusy(true);
    setError('');
    try { onChange(await normalizeLogo(file)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Logo tidak bisa dipakai.'); }
    finally { busy.current = false; setProcessing(false); onBusy(false); }
  }

  return <div className="logo-picker full-field">
    {value && <span className="logo-tile"><SenderLogo src={value} /></span>}
    <div>
      <p><strong>Logo</strong> <small>Opsional · PNG, JPG, WebP · maks. 5 MB</small></p>
      <div className="document-actions">
        <button type="button" className="invoice-button" disabled={disabled || processing} onClick={() => input.current?.click()}>{processing ? 'Memproses…' : value ? 'Ganti logo' : 'Pilih logo'}</button>
        {value && <button type="button" className="invoice-button subtle" disabled={disabled || processing} onClick={() => { setError(''); onChange(''); }}>Hapus logo</button>}
      </div>
      {error && <p className="invoice-error" role="alert">{error}</p>}
      <input ref={input} type="file" aria-label="File logo" accept="image/png,image/jpeg,image/webp" hidden onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void pick(file);
      }} />
    </div>
  </div>;
}

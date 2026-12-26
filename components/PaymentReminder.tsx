'use client';

import { useImperativeHandle, useRef, useState, type Ref } from 'react';

export type ReminderHandle = { open: () => void };

export default function PaymentReminder({ template, ref, onClose }: { template: string; ref: Ref<ReminderHandle>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const messageField = useRef<HTMLTextAreaElement>(null);
  const session = useRef(0);
  const [message, setMessage] = useState(template);
  const [feedback, setFeedback] = useState('');
  const [copying, setCopying] = useState(false);

  function open() {
    session.current++;
    setMessage(template);
    setFeedback('');
    setCopying(false);
    dialog.current?.showModal();
  }

  useImperativeHandle(ref, () => ({ open }));

  async function copy() {
    if (!message.trim() || copying) return;
    const current = session.current;
    const active = () => current === session.current && dialog.current?.open;
    setCopying(true);
    setFeedback('');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(message);
      if (active()) setFeedback('Pesan disalin. Tinggal tempel ke WhatsApp atau chat lain.');
    } catch {
      if (active()) {
        messageField.current?.focus();
        messageField.current?.select();
        setFeedback('Salin otomatis tidak tersedia. Teks sudah dipilih; salin manual.');
      }
    } finally {
      if (active()) setCopying(false);
    }
  }

  return <dialog className="invoice-dialog reminder-dialog" ref={dialog} aria-labelledby="reminder-title" onClose={onClose}>
      <h2 id="reminder-title" tabIndex={-1} autoFocus>Pengingat pembayaran</h2>
      <p>Edit pesan sebelum disalin. Tidak ada pesan yang dikirim otomatis.</p>
      <div className="invoice-form reminder-form">
        <label>Pesan pengingat <textarea ref={messageField} rows={7} value={message} readOnly={copying}
          onChange={event => { setMessage(event.target.value); setFeedback(''); }} /></label>
        <div className="document-actions">
          <button type="button" className="invoice-button" onClick={() => dialog.current?.close()}>Tutup</button>
          <button type="button" className="invoice-button primary" disabled={!message.trim() || copying} onClick={() => void copy()}>{copying ? 'Menyalin…' : 'Salin pesan'}</button>
        </div>
        <div className="reminder-feedback" role="status">{feedback}</div>
      </div>
    </dialog>;
}

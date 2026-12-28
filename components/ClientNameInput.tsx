'use client';

import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { ClientContact } from '@/types';

type Results = { query: string; contacts: ClientContact[]; failed?: boolean };

export default function ClientNameInput({ value, error, onChange, onSelect }: { value: string; error?: string; onChange: (name: string) => void; onSelect: (contact: ClientContact) => void }) {
  const { request: invoiceFetch } = useInvoiceWorkspace();
  const id = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Results | null>(null);
  const [active, setActive] = useState(-1);
  const [selected, setSelected] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const term = query === value ? query.trim() : '';
  const current = open && term.length >= 2 && results?.query === term ? results : null;
  const contacts = current?.contacts ?? [];
  const expanded = contacts.length > 0;

  useEffect(() => {
    if (!open || term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await invoiceFetch(`/api/clients/suggestions?q=${encodeURIComponent(term)}`, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('suggestions');
        const found = await response.json() as ClientContact[];
        if (!controller.signal.aborted) setResults({ query: term, contacts: found });
      } catch {
        if (!controller.signal.aborted) setResults({ query: term, contacts: [], failed: true });
      }
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [invoiceFetch, open, term]);

  useEffect(() => {
    const parent = list.current;
    const option = parent?.children[active];
    if (!parent || !option) return;
    const bounds = parent.getBoundingClientRect(), row = option.getBoundingClientRect();
    if (row.top < bounds.top) parent.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) parent.scrollTop += row.bottom - bounds.bottom;
  }, [active]);

  function choose(contact: ClientContact) {
    onSelect(contact);
    setQuery('');
    setOpen(false);
    setActive(-1);
    setSelected(contact.client_name);
  }
  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (term.length < 2) return;
      event.preventDefault();
      setOpen(true);
      if (expanded) setActive(index => (index + (event.key === 'ArrowDown' ? 1 : index < 0 ? 0 : -1) + contacts.length) % contacts.length);
    } else if (event.key === 'Enter' && expanded && contacts[active]) {
      event.preventDefault();
      choose(contacts[active]);
    }
  }

  return <div className="client-suggestions">
    <label htmlFor={`${id}-name`}>Nama pelanggan</label>
    <input id={`${id}-name`} name="client_name" aria-invalid={error ? true : undefined} required value={value} placeholder="Nama orang atau perusahaan" maxLength={160} autoComplete="off"
      role="combobox" aria-describedby={error ? `${id}-error ${id}-note` : `${id}-note`} aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? `${id}-options` : undefined}
      aria-activedescendant={expanded && contacts[active] ? `${id}-option-${active}` : undefined}
      onChange={event => {
        const name = event.target.value;
        onChange(name);
        setQuery(name);
        setOpen(true);
        setActive(-1);
        setSelected(null);
      }}
      onFocus={() => setOpen(true)} onBlur={() => { setOpen(false); setActive(-1); }} onKeyDown={keyboard} />
    {error && <p id={`${id}-error`} className="editor-field-error">{error}</p>}
    {expanded && <ul className="client-options" id={`${id}-options`} role="listbox" aria-label="Pelanggan dari riwayat" ref={list}>
      {contacts.map((contact, index) => <li key={index} id={`${id}-option-${index}`} role="option" aria-selected={index === active}
        onPointerDown={event => event.preventDefault()} onClick={() => choose(contact)}>
        <strong>{contact.client_name}</strong>
        {(contact.client_email || contact.client_address) && <span>{[contact.client_email, contact.client_address].filter(Boolean).join(' · ')}</span>}
      </li>)}
    </ul>}
    <p className="client-suggestion-note" id={`${id}-note`} role="status">{selected === value ? 'Kontak disalin ke Detail tambahan.' : current?.failed ? 'Riwayat belum bisa dimuat. Isi manual.' : current && !expanded ? 'Pelanggan tidak ditemukan. Lanjut isi manual.' : ''}</p>
  </div>;
}

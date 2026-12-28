'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef, useState } from 'react';
import BrandMark from '@/components/BrandMark';
import ThemeToggle from '@/components/ThemeToggle';
import BetaSignOut from '@/components/BetaSignOut';

const sections = [
  { href: '/ruang-kerja', label: 'Daftar invoice' },
  { href: '/pelanggan', label: 'Daftar pelanggan' },
  { href: '/profil-bisnis', label: 'Profil bisnis' },
  { href: '/bantuan', label: 'Bantuan' },
];

export default function Header() {
  const pathname = usePathname();
  const [openPath, setOpenPath] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const open = openPath !== null && openPath === pathname;
  return (
    <header className="invoice-header" onKeyDown={event => {
      if (event.key !== 'Escape' || !open || !toggle.current?.getClientRects().length) return;
      setOpenPath(null);
      toggle.current.focus();
    }}>
      <div className="invoice-header-inner">
        <Link href="/ruang-kerja" className="invoice-brand" aria-label="Invoice Pro — daftar invoice">
          <BrandMark />
          <span>Invoice Pro</span>
        </Link>
        <button className="invoice-button workspace-menu-toggle" ref={toggle} type="button" aria-controls="workspace-navigation" aria-expanded={open} onClick={() => setOpenPath(open ? null : pathname)}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d={open ? 'm5 5 10 10M15 5 5 15' : 'M4 6h12M4 10h12M4 14h12'} /></svg>Menu
        </button>
        <nav className="invoice-nav" aria-label="Navigasi ruang kerja" id="workspace-navigation" data-open={open}>
          {sections.map(({ href, label }) => <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={() => {
            if (!open) return;
            setOpenPath(null);
            if (pathname === href) toggle.current?.focus();
          }}>{label}</Link>)}
        </nav>
        <div className="invoice-header-actions">
          <ThemeToggle />
          <BetaSignOut />
        </div>
      </div>
    </header>
  );
}

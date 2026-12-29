'use client';

import Link from 'next/link';
import { useRef } from 'react';
import styles from './public-surface.module.css';

export default function PublicMobileMenu() {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  function closeMenu() {
    if (menu.current) menu.current.open = false;
  }

  return (
    <details className={styles.mobileMenu} ref={menu} onKeyDown={event => {
      if (event.key !== 'Escape' || !menu.current?.open) return;
      event.preventDefault();
      closeMenu();
      trigger.current?.focus();
    }}>
      <summary className="invoice-button" ref={trigger}>
        <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <path d="M4 6h12M4 10h12M4 14h12" />
          <path d="m5 5 10 10M15 5 5 15" />
        </svg>
        Menu
      </summary>
      <div>
        <a href="#cara-kerja" onClick={closeMenu}>Cara kerja</a>
        <a href="#faq" onClick={closeMenu}>FAQ</a>
        <Link href="/bantuan" onNavigate={closeMenu}>Bantuan</Link>
      </div>
    </details>
  );
}

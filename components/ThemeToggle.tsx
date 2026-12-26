'use client';

import { useSyncExternalStore } from 'react';

function isDark() { return document.documentElement.classList.contains('dark'); }
function subscribe(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

export default function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  function toggle() {
    const enabled = !isDark();
    document.documentElement.classList.toggle('dark', enabled);
    try { localStorage.setItem('theme', enabled ? 'dark' : 'light'); } catch { /* tetap bisa ganti tema tanpa penyimpanan */ }
  }
  return <button type="button" className="invoice-theme" aria-label="Mode gelap" aria-pressed={dark} onClick={toggle}>
    {dark ? <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></svg> : <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20.5 14.5A8.9 8.9 0 0 1 9.5 3.5 8.8 8.8 0 1 0 20.5 14.5Z"/></svg>}
    <span>{dark ? 'Gelap' : 'Terang'}</span>
  </button>;
}

import Link from 'next/link';
export default function PublicFooter({ currentPage }: { currentPage?: '/bantuan' | '/privasi' }) {
  return <footer className="public-footer noprint">
    <span>Invoice Pro</span>
    <nav aria-label="Informasi Invoice Pro">
      <Link href="/bantuan" className="footer-help" aria-current={currentPage === '/bantuan' ? 'page' : undefined}><svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="7.25"/><path d="M8.35 7.9a1.66 1.66 0 1 1 2.5 1.43c-.57.34-.85.67-.85 1.42m0 2.45h.01"/></svg>Bantuan</Link>
      <Link href="/privasi" className="footer-privacy" aria-current={currentPage === '/privasi' ? 'page' : undefined}>Privasi</Link>
    </nav>
  </footer>;
}

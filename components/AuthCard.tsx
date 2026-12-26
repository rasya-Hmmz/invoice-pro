import Link from 'next/link';
import BackLink from '@/components/BackLink';
import BrandMark from '@/components/BrandMark';
import PublicFooter from '@/components/PublicFooter';
import type { ReactNode } from 'react';
import styles from './public-surface.module.css';

export default function AuthCard({ label, title, description, children, backHref = "/", backDestination = "beranda", reading = false, currentPage }: { label: string; title: string; description: string; children: ReactNode; backHref?: string; backDestination?: string; reading?: boolean; currentPage?: '/bantuan' | '/privasi' }) {
  return <div className={`auth-workspace ${styles.authArea}${reading ? ` ${styles.reading}` : ''}`}>
    <div className="auth-frame">
      <nav className="auth-topbar noprint" aria-label="Navigasi halaman">
        <BackLink href={backHref} destination={backDestination} />
        <Link href="/" className="auth-brand" aria-label="Invoice Pro – beranda"><BrandMark /> Invoice Pro</Link>
      </nav>
      <main className="auth-card" aria-labelledby="auth-title">
        <div className="auth-heading">
          <p className="auth-label">{label}</p><h1 id="auth-title">{title}</h1><p className="auth-description">{description}</p>
        </div>
        {children}
      </main>
      <PublicFooter currentPage={currentPage} />
    </div>
  </div>;
}

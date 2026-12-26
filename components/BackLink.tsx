import Link from 'next/link';

export default function BackLink({ href, destination, scroll }: { href: string; destination: string; scroll?: boolean }) {
  return <Link href={href} scroll={scroll} className="back-link noprint">
    <span className="back-link-icon" aria-hidden="true"><svg viewBox="0 0 20 20" focusable="false"><path d="M16 10H4m5-5-5 5 5 5" /></svg></span>{`Kembali ke ${destination}`}
  </Link>;
}

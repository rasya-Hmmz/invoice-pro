import Link from 'next/link';

export const metadata = { title: "Konfirmasi email" };
import AuthCard from '@/components/AuthCard';
import AuthForm from '@/components/AuthForm';
import ConfirmationEmail from '@/components/ConfirmationEmail';
import { Suspense } from 'react';
import { connection } from 'next/server';
import { mode } from '@/lib/beta-config';


export default function Page() {
  return <Suspense fallback={<p role="status">Memuat…</p>}><Confirmation /></Suspense>;
}

async function Confirmation() {
  await connection();
  if (mode() !== 'public') return <AuthCard label="AKSES AKUN" title="Konfirmasi email" description="Konfirmasi email tidak tersedia dalam mode ini." backHref="/masuk" backDestination="halaman masuk">
    <p className="auth-links"><Link href="/masuk">Masuk</Link></p>
  </AuthCard>;
  return <AuthCard label="LANGKAH 2 DARI 2" title="Konfirmasi email" backHref="/daftar" backDestination="pendaftaran" description="Masukkan kode dari email pendaftaran. Belum menerima kode? Periksa folder spam atau kirim ulang kode.">
    <AuthForm action="/api/session/confirm" submit="Konfirmasi email" resendConfirmation>
    <ConfirmationEmail />
    <label>Kode 6 digit<input name="token" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
  </AuthForm>
    <p className="auth-links"><Link href="/masuk">Masuk</Link></p>
  </AuthCard>;
}

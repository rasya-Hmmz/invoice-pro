import Link from 'next/link';

export const metadata = { title: "Daftar" };
import AuthCard from '@/components/AuthCard';
import AuthForm from '@/components/AuthForm';
import { Suspense } from 'react';
import { connection } from 'next/server';
import { mode } from '@/lib/beta-config';

async function Registration() {
  await connection();
  if (mode() !== 'public') return <p>Pendaftaran belum dibuka.</p>;
  return <AuthForm action="/api/session/signup" submit="Daftar">
    <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
    <label>Kata sandi<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} aria-describedby="password-help" required /></label><p className="auth-help" id="password-help">Minimal 12 karakter.</p>
  </AuthForm>;
}

export default function Page() {
  return <AuthCard label="LANGKAH 1 DARI 2" title="Buat akun bisnis" description="Gunakan email aktif untuk menerima kode konfirmasi.">
    <Suspense fallback={<p role="status">Memuat…</p>}><Registration /></Suspense>
    <p className="auth-links">Sudah punya akun? <Link href="/masuk">Masuk</Link></p>
  </AuthCard>;
}

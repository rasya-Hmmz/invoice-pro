import Link from 'next/link';
import AuthCard from '@/components/AuthCard';
import AuthForm from '@/components/AuthForm';
import { mode } from '@/lib/beta-config';
import { Suspense } from 'react';
import { connection } from 'next/server';

async function SignupLinks() {
  await connection();
  return mode() === 'public' ? <div className="auth-links"><p>Belum punya akun? <Link href="/daftar">Daftar</Link></p><Link href="/konfirmasi">Konfirmasi email</Link></div> : null;
}

export default function Page() {
  return (
    <AuthCard label="RUANG KERJA" title="Masuk ke akun" description="Kelola invoice dan pembayaran bisnis Anda.">
      <AuthForm action="/api/session/login" submit="Masuk">
        <label>Email
          <input name="email" type="email" autoComplete="username" maxLength={254} required />
        </label>
        <label>Kata sandi
          <input name="password" type="password" autoComplete="current-password" maxLength={256} required />
        </label>
      </AuthForm>
      <p className="auth-links"><Link href="/lupa-sandi">Lupa kata sandi?</Link></p>
      <Suspense fallback={null}><SignupLinks /></Suspense>
    </AuthCard>
  );
}
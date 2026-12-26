export const metadata = { title: "Lupa kata sandi" };
import AuthCard from '@/components/AuthCard';
import AuthForm from '@/components/AuthForm';

export default function Page() {
  return <AuthCard label="PEMULIHAN AKUN · 1/2" title="Lupa kata sandi?" backHref="/masuk" backDestination="halaman masuk" description="Masukkan email yang Anda pakai saat daftar Invoice Pro.">
    <AuthForm action="/api/session/forgot" submit="Kirim kode pemulihan">
      <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
    </AuthForm>
  </AuthCard>;
}

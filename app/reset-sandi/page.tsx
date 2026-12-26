import Link from 'next/link';

export const metadata = { title: "Buat kata sandi baru" };
import AuthCard from '@/components/AuthCard';
import AuthForm from '@/components/AuthForm';

export default function Page() {
  return <AuthCard label="PEMULIHAN AKUN · 2/2" title="Buat kata sandi baru" backHref="/lupa-sandi" backDestination="pemulihan" description="Gunakan kode dari email pemulihan, lalu pilih kata sandi baru.">
    <AuthForm action="/api/session/reset" submit="Simpan kata sandi baru">
      <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
      <label>Kode 6 digit<input name="token" inputMode="numeric" autoComplete="one-time-code" aria-describedby="reset-code-help" pattern="[0-9]{6}" maxLength={6} required /></label>
      <p id="reset-code-help" className="auth-help">Kode dikirim lewat email. Cek kotak masuk dan folder spam.</p>
      <div className="document-actions"><span>Belum dapat kode?</span><Link href="/lupa-sandi" className="invoice-button">Minta kode baru</Link></div>
      <label>Kata sandi baru<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} aria-describedby="reset-password-help" required /></label>
      <p id="reset-password-help" className="auth-help">Minimal 12 karakter.</p>
      <label>Ulangi kata sandi baru<input name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={256} required /></label>
    </AuthForm>
    <p className="auth-links"><Link href="/masuk">Masuk</Link></p>
  </AuthCard>;
}

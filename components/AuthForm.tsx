'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { confirmationEmailKey, packConfirmationEmail } from '@/lib/auth-email-handoff';

type Feedback = { text: string; confirm?: boolean; reset?: boolean; ok: boolean };

export default function AuthForm({ action, submit, children, resendConfirmation = false }: { action: string; submit: string; children: ReactNode; resendConfirmation?: boolean }) {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const recoveryTitle = useRef<HTMLHeadingElement>(null);
  const retryEmail = useRef(false);
  const recoveryReady = Boolean(feedback?.ok && feedback.reset && action.endsWith('/forgot'));
  const [showPassword, setShowPassword] = useState(false);
  const hasPassword = ['/api/session/login', '/api/session/signup', '/api/session/reset'].includes(action);
  useEffect(() => {
    if (recoveryReady) recoveryTitle.current?.focus();
    else if (retryEmail.current) {
      retryEmail.current = false;
      formRef.current?.querySelector<HTMLInputElement>('input[name="email"]')?.focus();
    }
  }, [recoveryReady]);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const resend = submitter?.getAttribute('formaction') === '/api/session/resend-confirmation' && action === '/api/session/confirm';
    const endpoint = resend ? '/api/session/resend-confirmation' : action;
    const body = new URLSearchParams();
    for (const [key, value] of new FormData(form)) if (typeof value === 'string' && (!resend || key === 'email')) body.append(key, value);
    busy.current = true;
    setPending(true);
    setFeedback(null);
    let navigating = false;
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { Accept: 'application/json' }, body, signal: AbortSignal.timeout(20000) });
      const result = await response.json();
      if (response.ok && typeof result.destination === 'string') {
        window.location.replace(result.destination);
        navigating = true;
        return;
      }
      if (action === '/api/session/signup' && result.confirm === true) {
        try {
          const email = packConfirmationEmail(body.get('email') ?? '', Date.now());
          if (email) sessionStorage.setItem(confirmationEmailKey, email);
        } catch { /* Confirmation also accepts manual entry. */ }
      }
      setFeedback({ text: result.message, confirm: result.confirm === true, reset: result.reset === true, ok: response.ok });
    } catch { setFeedback({ text: 'Koneksi bermasalah. Coba lagi sebentar.', ok: false }); }
    finally {
      if (!navigating) {
        busy.current = false;
        setPending(false);
      }
    }
  }
  if (recoveryReady) return <section className="auth-recovery-next" aria-labelledby="recovery-next-title">
    <h2 id="recovery-next-title" ref={recoveryTitle} tabIndex={-1}>Cek email Anda</h2>
    <p>{feedback?.text}</p>
    <Link href="/reset-sandi" className="invoice-button primary">Masukkan kode</Link>
    <button type="button" className="invoice-button subtle" onClick={() => {
      retryEmail.current = true;
      setFeedback(null);
    }}>Coba email lain</button>
  </section>;
  return <form ref={formRef} className="invoice-form auth-form" method="post" action={action} onSubmit={send} aria-busy={pending}>
    {children}
    {feedback && <div className="auth-feedback" data-ok={feedback.ok} role={feedback.ok ? 'status' : 'alert'}>{feedback.text}{feedback.confirm && !action.endsWith('/confirm') && <Link href="/konfirmasi">Masukkan kode konfirmasi</Link>}</div>}
    <button className="invoice-button primary" type="submit" disabled={pending}>{pending ? 'Memproses…' : submit}</button>
    {resendConfirmation && <button className="invoice-button subtle auth-resend" type="submit" formAction="/api/session/resend-confirmation" formNoValidate disabled={pending}>Kirim ulang kode</button>}
    {hasPassword && <button type="button" className="invoice-button subtle auth-toggle" onClick={() => {
      const visible = !showPassword;
      formRef.current?.querySelectorAll<HTMLInputElement>('input[name="password"], input[name="confirmation"]').forEach(input => {
        input.type = visible ? 'text' : 'password';
      });
      setShowPassword(visible);
    }}>{showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}</button>}
  </form>;
}

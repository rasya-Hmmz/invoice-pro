import { NextRequest, NextResponse } from 'next/server';
import { betaConfig, mode } from '@/lib/beta-config';
import { betaAuth, isSameOrigin, privateResponse, verifyBetaUser, workspaceUser } from '@/lib/beta-auth';
import { onlineStorageReady } from '@/lib/online-storage';
import { expectedWorkspaceHeader } from '@/lib/workspace-headers';

function message(request: NextRequest, status: number, text: string, confirm = false) {
  if (request.headers.get('accept') === 'application/json') return privateResponse(NextResponse.json({ message: text, confirm, reset: status === 202 && request.nextUrl.pathname.endsWith('/forgot') }, { status }));
  // Only fixed strings defined in this file may be used here.
  return privateResponse(new NextResponse(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invoice Pro</title><main><h1>Invoice Pro</h1><p>${text}</p>${status === 202 && request.nextUrl.pathname.endsWith('/forgot') ? '<a href="/reset-sandi">Masukkan kode</a> · <a href="/lupa-sandi">Coba email lain</a> · ' : ''}${confirm ? '<a href="/konfirmasi">Masukkan kode konfirmasi</a> · ' : ''}<a href="/masuk">Kembali ke halaman masuk</a></main></html>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
}

type Context = { params: Promise<{ action: string }> };
const hosted = () => ['beta', 'public'].includes(mode());

export async function GET(request: NextRequest, { params }: Context) {
  const status = (code: number) => privateResponse(new NextResponse(null, { status: code }));
  if ((await params).action !== 'check') return status(404);
  const config = betaConfig();
  if (!config || !hosted()) return status(503);
  try {
    const auth = betaAuth(request, config);
    const user = await verifyBetaUser(auth, { readOnly: true });
    if (user.status !== 200) return status(user.status);
    if (request.headers.get(expectedWorkspaceHeader) !== user.id) return status(409);
    return status(204);
  } catch { return status(503); }
}

export async function POST(request: NextRequest, { params }: Context) {
  if (!isSameOrigin(request)) return message(request, 403, 'Permintaan tidak diizinkan.');
  const { action } = await params;
  const config = betaConfig();
  if (!config || !hosted() || (action !== 'logout' && !onlineStorageReady())) return message(request, 503, 'Ruang kerja beta belum tersedia.');
  const auth = betaAuth(request, config);
  const redirect = (path: string) => NextResponse.redirect(new URL(path, config.origin), 303);
  const continueTo = (destination: string) => request.headers.get('accept') === 'application/json'
    ? NextResponse.json({ destination })
    : redirect(destination);
  try {
    if (action === 'logout') {
      const result = await auth.call('sign-out', {});
      if (!result.ok) return auth.respond(message(request, 503, 'Belum bisa keluar. Coba lagi.'));
      auth.apply(result.cookies);
      return auth.respond(redirect('/masuk'), null);
    }
    if (!['login','forgot','reset'].includes(action) && !(['signup','confirm','resend-confirmation'].includes(action) && mode() === 'public')) return message(request, 404, 'Halaman tidak ditemukan.');
    if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) return message(request, 400, 'Formulir tidak valid.');
    const reader = request.body?.getReader();
    if (!reader) return message(request, 400, 'Formulir tidak valid.');
    let size = 0, body = '';
    const decoder = new TextDecoder();
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 4096) { await reader.cancel(); return message(request, 413, 'Formulir terlalu besar.'); }
      body += decoder.decode(chunk.value, { stream: true });
    }
    const form = new URLSearchParams(body + decoder.decode());
    const email = form.get('email')?.trim(), password = form.get('password');
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) return message(request, 400, 'Periksa alamat email.');
    if (action === 'resend-confirmation') {
      const sent = await auth.call('email-otp/send-verification-otp', { email, type: 'email-verification' }, false);
      if (sent.status === 429) return message(request, 429, 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.');
      if (sent.status >= 500 || sent.status === 403) return message(request, 503, 'Pengiriman kode belum tersedia. Coba lagi nanti.');
      return message(request, 202, 'Jika email terdaftar dan belum dikonfirmasi, cek kotak masuk atau spam untuk kode baru.');
    }
    if (action === 'forgot') {
      const result = await auth.call('email-otp/request-password-reset', { email }, false);
      if (result.status === 429) return message(request, 429, 'Terlalu banyak percobaan. Coba lagi nanti.');
      if (result.status === 403 || result.status >= 500) return message(request, 503, 'Pemulihan belum tersedia. Coba lagi nanti.');
      return message(request, 202, 'Kalau email ini terdaftar, kode pemulihan akan dikirim. Cek kotak masuk atau folder spam.');
    }
    if (action === 'reset') {
      const token = form.get('token');
      if (!token || !/^\d{6}$/.test(token)) return message(request, 400, 'Masukkan kode pemulihan 6 digit.');
      if (!password || password.length < 12 || password.length > 256) return message(request, 400, 'Gunakan kata sandi antara 12 dan 256 karakter.');
      if (password !== form.get('confirmation')) return message(request, 400, 'Kata sandi baru dan ulangannya harus sama.');
      const result = await auth.call('email-otp/reset-password', { email, otp: token, password }, false);
      if (result.status === 429) return message(request, 429, 'Terlalu banyak percobaan. Coba lagi nanti.');
      if (result.status === 403 || result.status >= 500) return message(request, 503, 'Pemulihan belum tersedia. Coba lagi nanti.');
      if (!result.ok || (result.data?.success !== true && result.data?.status !== true)) return message(request, 400, 'Kode tidak valid atau sudah kedaluwarsa.');
      return privateResponse(continueTo('/masuk?pulih=1'));
    }
    if (action === 'confirm') {
      const token = form.get('token');
      if (!token || !/^\d{6}$/.test(token)) return message(request, 400, 'Masukkan kode konfirmasi 6 digit.', true);
      const verification = await auth.call('email-otp/verify-email', { email, otp: token }, false);
      if (verification.status === 429) return message(request, 429, 'Terlalu banyak percobaan. Coba lagi nanti.', true);
      if (!verification.ok || verification.data?.status !== true) return message(request, 400, 'Kode tidak valid atau sudah kedaluwarsa.', true);
      // Ignore any session emitted by verifyOtp; sign-in is explicit and separate.
      return privateResponse(continueTo('/masuk?terkonfirmasi=1'));
    }
    if (!password || password.length > 256) return message(request, 400, 'Periksa email dan kata sandi.');
    if (action === 'signup') {
      if (password.length < 12) return message(request, 400, 'Gunakan kata sandi minimal 12 karakter.');
      const registration = await auth.call('sign-up/email', { email, password, name: email.split('@')[0], callbackURL: new URL('/masuk', config.origin).href }, false);
      if (registration.ok) {
        const sent = await auth.call('email-otp/send-verification-otp', { email, type: 'email-verification' }, false);
        if (!sent.ok) return message(request, sent.status === 429 ? 429 : 503, 'Akun mungkin sudah dibuat, tetapi kode belum terkirim. Buka halaman konfirmasi dan pilih Kirim ulang kode.', true);
      }
      // Never grant an app session from sign-up; use confirmed email and a separate login.
      if (registration.status === 429) return message(request, 429, 'Terlalu banyak percobaan. Coba lagi nanti.');
      if (!registration.ok && registration.status >= 500) return message(request, 503, 'Pendaftaran belum tersedia. Coba lagi nanti.');
      return message(request, 202, 'Jika pendaftaran berhasil, cek kode di email dan konfirmasi akun, lalu masuk.', true);
    }
    const result = await auth.call('sign-in/email', { email, password });
    if (!result.ok || !result.data?.user) return auth.respond(message(request, result.status === 429 ? 429 : result.status >= 500 ? 503 : 401, 'Tidak bisa masuk. Periksa email dan kata sandi, lalu coba lagi.'));
    const id = workspaceUser(result.data.user);
    if (!id) return auth.respond(message(request, 403, 'Akun belum terkonfirmasi atau belum punya akses.', mode() === 'public'), null);
    auth.apply(result.cookies);
    return auth.respond(continueTo('/ruang-kerja'), id);
  } catch { return auth.respond(message(request, 503, 'Layanan masuk belum tersedia. Coba lagi.')); }
}

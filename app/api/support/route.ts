import { NextRequest } from 'next/server';
import { isSameOrigin } from '@/lib/beta-auth';

import { createHash } from 'node:crypto';
import { invoicePool } from '@/lib/postgres-workspace';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  const { RESEND_API_KEY: key, RESEND_FROM: from, INVOICE_SUPPORT_EMAIL: to } = process.env;
  if (!key?.trim() || !from?.trim() || !to?.trim()) return new Response(null, { status: 503 });
  if (request.headers.get('content-type') !== 'application/json') return new Response(null, { status: 415 });
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  const decoder = new TextDecoder();
  let size = 0, body = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 16384) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      body += decoder.decode(value, { stream: true });
    }
    const { email, message } = JSON.parse(body + decoder.decode());
    if (typeof email !== 'string' || email.length > 254 || !/^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email) || /\s/.test(email) || typeof message !== 'string' || !message.trim() || message.length > 2000) {
      return new Response(null, { status: 400 });
    }
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
    const bucket = createHash('sha256').update(ip).digest('hex');
    const limit = await Promise.resolve().then(() => invoicePool().query(
      'SELECT invoice_data.reserve_report($1) AS allowed', [bucket],
    )).catch(() => null);
    if (!limit) return new Response(null, { status: 503 });
    if (!limit.rows[0]?.allowed) return new Response(null, { status: 429 });
    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], reply_to: [email], subject: 'Laporan bantuan Invoice Pro', text: `Email pelapor: ${email}\n\n${message.trim()}` }),
    }).catch(() => null);
    if (!result?.ok) return new Response(null, { status: 502 });
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 400 });
  }
}

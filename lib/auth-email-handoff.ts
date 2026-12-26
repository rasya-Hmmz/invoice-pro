export const confirmationEmailKey = 'invoice-pro:confirmation-email';
const lifetime = 15 * 60 * 1000;
const validEmail = (email: unknown): email is string => typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(email);

export function packConfirmationEmail(raw: string, now: number) {
  const email = raw.trim();
  return validEmail(email) ? JSON.stringify({ email, at: now }) : null;
}

export function readConfirmationEmail(raw: string | null, now: number) {
  try {
    const value = JSON.parse(raw ?? 'null');
    if (!validEmail(value?.email) || !Number.isFinite(value.at) || now < value.at || now - value.at >= lifetime) return '';
    return value.email as string;
  } catch { return ''; }
}

export function mode() {
  const selected = process.env.INVOICE_MODE ?? (process.env.NODE_ENV === 'development' ? 'local' : 'disabled');
  if (process.env.VERCEL === '1' && selected !== 'public') return 'disabled';
  return selected;
}
export const accountId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
export const workspaceCookie = 'invoice-workspace';

export function betaConfig() {
  const base = process.env.NEON_AUTH_BASE_URL;
  const secret = process.env.NEON_AUTH_COOKIE_SECRET;
  const origin = process.env.INVOICE_BETA_ORIGIN;
  if (!base || !secret || secret.length < 32 || !origin) return null;
  try {
    const url = new URL(base);
    if (url.username || url.password || url.search || url.hash) return null;
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) return null;
    const app = new URL(origin);
    if (app.origin !== origin || (app.protocol !== 'https:' && !(app.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(app.hostname)))) return null;
    return { url: url.href.replace(/\/$/, ''), secret, origin };
  } catch { return null; }
}

export const accountAllowed = (id: string) => accountId(id) && (mode() === 'public' || isInvited(id));

export function isInvited(id: string) {
  return accountId(id) && (process.env.INVOICE_BETA_USERS ?? '').split(',').some(value => value.trim() === id);
}

import { createNeonAuth } from '@neon/auth/next/server';
import { NextRequest, NextResponse } from 'next/server';
import { accountAllowed, betaConfig, mode, workspaceCookie } from './beta-config';

export function privateResponse<T extends Response>(response: T) {
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}

export function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  return Boolean(origin && origin === betaConfig()?.origin);
}

export function betaAuth(request: NextRequest, config: NonNullable<ReturnType<typeof betaConfig>>) {
  const cookies: string[] = [];
  const secure = config.origin.startsWith('https:');
  const handler = createNeonAuth({ baseUrl: config.url, cookies: { secret: config.secret, sessionDataTtl: 30 }, logLevel: 'silent' }).handler();
  async function call(path: string, input?: Record<string, string>, forwardCookies = true, readOnly = false) {
    const url = new URL('/api/session', config.origin);
    if (path === 'get-session') {
      url.searchParams.set('disableCookieCache', 'true');
      if (readOnly) url.searchParams.set('disableRefresh', 'true');
    }
    const headers = new Headers({ origin: config.origin });
    if (forwardCookies && request.headers.has('cookie')) headers.set('cookie', request.headers.get('cookie')!);
    if (input) headers.set('content-type', 'application/json');
    const init = { method: input ? 'POST' : 'GET', headers, body: input ? JSON.stringify(input) : undefined };
    const response = await handler[input ? 'POST' : 'GET'](new Request(url, init), { params: Promise.resolve({ path: path.split('/') }) });
    return { status: response.status, ok: response.ok, cookies: response.headers.getSetCookie(), data: await response.json().catch(() => undefined) };
  }
  return { call, apply(values: string[]) { cookies.push(...values); }, respond(response: NextResponse, workspace?: string | null) {
    if (workspace !== undefined) response.cookies.set(workspaceCookie, workspace ?? '', { secure, sameSite: 'lax', path: '/', ...(workspace ? {} : { maxAge: 0 }) });
    for (const value of cookies) response.headers.append('set-cookie', value);
    return privateResponse(response);
  } };
}

type User = { id?: string; emailVerified?: boolean };
export function workspaceUser(user: User | null | undefined) {
  return typeof user?.id === 'string' && accountAllowed(user.id) && (mode() !== 'public' || user.emailVerified === true) ? user.id : null;
}

export async function verifyBetaUser(auth: ReturnType<typeof betaAuth>, { readOnly = false } = {}) {
  const response = await auth.call('get-session', undefined, true, readOnly);
  if (response.status === 403) return { status: 403 } as const;
  const absent = response.data === null || (response.data?.user === null && response.data?.session === null);
  if (response.status === 401 || (response.ok && absent)) return { status: 401 } as const;
  if (!response.ok || !response.data?.user || !response.data?.session) return { status: 503 } as const;
  const id = workspaceUser(response.data.user);
  if (!id) return { status: 403 } as const;
  if (!readOnly) auth.apply(response.cookies);
  return { status: 200, id, emailVerified: response.data.user.emailVerified === true } as const;
}

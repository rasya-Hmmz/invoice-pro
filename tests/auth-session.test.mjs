import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (['next/server', 'next/headers', 'next/navigation'].includes(specifier)) return next(`${specifier}.js`, context);
    if (specifier.startsWith('@/')) return next(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    if (context.parentURL?.endsWith('.ts') && /^\.{1,2}\/[\w-]+$/.test(specifier)) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const { NextRequest } = await import('next/server');
const sessionRoute = await import('../app/api/session/[action]/route.ts');
const { invoiceFailure } = await import('../lib/invoice-response.ts');
const { InvoiceInputError } = await import('../lib/invoice-input.ts');
hooks.deregister();

const origin = 'http://127.0.0.1:5000';
const account = '00000000-0000-4000-8000-000000000001';

async function withAuth(t, respond, exercise) {
  const server = createServer(respond).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  for (const [key, value] of Object.entries({
    INVOICE_MODE: 'public',
    INVOICE_DATABASE_URL: '',
    VERCEL: '',
    INVOICE_BETA_ORIGIN: origin,
    NEON_AUTH_BASE_URL: `http://127.0.0.1:${server.address().port}`,
    NEON_AUTH_COOKIE_SECRET: 'local-test-fixture-only-cookie-secret',
  })) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  await exercise();
}

function request(action, init = {}) {
  return new NextRequest(`${origin}/api/session/${action}`, {
    ...init,
    headers: { cookie: `__Secure-neon-auth.session_token=fixture; invoice-workspace=${account}`, ...init.headers },
  });
}

const params = action => ({ params: Promise.resolve({ action }) });
const json = (response, status, body, headers = {}) => {
  response.writeHead(status, { 'content-type': 'application/json', ...headers });
  response.end(JSON.stringify(body));
};

test('logout clears the session and workspace cookies without invoice storage', async t => {
  let calls = 0;
  await withAuth(t, (req, res) => {
    calls++;
    assert.equal(req.url, '/sign-out');
    json(res, 200, { success: true }, { 'set-cookie': '__Secure-neon-auth.session_token=; Path=/; Max-Age=0; HttpOnly; Secure' });
  }, async () => {
    const logout = source => sessionRoute.POST(request('logout', { method: 'POST', headers: { origin: source } }), params('logout'));
    assert.equal((await logout('https://different.example')).status, 403);
    assert.equal(calls, 0);
    const response = await logout(origin);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), `${origin}/masuk`);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.match(response.headers.getSetCookie().join('\n'), /invoice-workspace=;[^\n]*Max-Age=0/);
    assert.match(response.headers.getSetCookie().join('\n'), /neon-auth\.session_token=;[^\n]*[Mm]ax-[Aa]ge=0/);
    assert.equal(calls, 1);
    assert.equal((await sessionRoute.POST(request('login', { method: 'POST', headers: { origin } }), params('login'))).status, 503);
    assert.equal(calls, 1);
  });
});

test('session check revalidates the current account without touching invoice storage', async t => {
  let upstreamUrl;
  await withAuth(t, (req, res) => {
    upstreamUrl = req.url;
    json(res, 200, { user: { id: account, emailVerified: true }, session: { userId: account } }, { 'set-cookie': '__Secure-neon-auth.session_token=; Path=/; Max-Age=0; HttpOnly; Secure' });
  }, async () => {
    const check = expected => sessionRoute.GET(request('check', { headers: expected ? { 'x-invoice-workspace': expected } : {} }), params('check'));
    const response = await check(account);
    assert.equal(response.status, 204);
    assert.equal(response.headers.getSetCookie().length, 0);
    const upstream = new URL(upstreamUrl, origin);
    assert.equal(upstream.pathname, '/get-session');
    assert.equal(upstream.searchParams.get('disableCookieCache'), 'true');
    assert.equal(upstream.searchParams.get('disableRefresh'), 'true');
    assert.equal(await response.text(), '');
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal((await check()).status, 409);
    assert.equal((await check('00000000-0000-4000-8000-000000000002')).status, 409);
    assert.equal((await sessionRoute.GET(request('logout'), params('logout'))).status, 404);
  });
});

test('session check distinguishes unavailable auth from expired or revoked access', async t => {
  let send;
  await withAuth(t, (req, res) => send(res), async () => {
    const check = () => sessionRoute.GET(request('check', { headers: { 'x-invoice-workspace': account } }), params('check'));
    for (const [upstream, body, expected] of [
      [200, null, 401],
      [200, { user: null, session: null }, 401],
      [401, {}, 401],
      [403, {}, 403],
      [200, { user: { id: account, emailVerified: false }, session: { userId: account } }, 403],
      [429, {}, 503],
      [502, {}, 503],
      [408, {}, 503],
      [200, {}, 503],
    ]) {
      send = res => json(res, upstream, body);
      const response = await check();
      assert.equal(response.status, expected, `upstream ${upstream}, body ${JSON.stringify(body)}`);
      assert.equal(response.headers.getSetCookie().length, 0);
      assert.match(response.headers.get('cache-control'), /no-store/);
    }
    send = res => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('invalid response'); };
    assert.equal((await check()).status, 503);
    send = res => res.destroy();
    assert.equal((await check()).status, 503);
  });
});

test('session check still requires a beta invitation in beta mode', async t => {
  const prior = process.env.INVOICE_BETA_USERS;
  t.after(() => { if (prior === undefined) delete process.env.INVOICE_BETA_USERS; else process.env.INVOICE_BETA_USERS = prior; });
  await withAuth(t, (req, res) => json(res, 200, { user: { id: account }, session: { userId: account } }), async () => {
    process.env.INVOICE_MODE = 'beta';
    const check = () => sessionRoute.GET(request('check', { headers: { 'x-invoice-workspace': account } }), params('check'));
    process.env.INVOICE_BETA_USERS = '';
    assert.equal((await check()).status, 403);
    process.env.INVOICE_BETA_USERS = account;
    assert.equal((await check()).status, 204);
  });
});

test('unexpected database failures log only a fixed event and return a generic response', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const error = Object.assign(new Error('private invoice name'), { detail: 'private contact', query: 'private query' });
  const response = invoiceFailure(error);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'Invoice tidak bisa diproses. Coba lagi.' });
  assert.deepEqual(log.mock.calls.map(call => call.arguments), [['Invoice request failed']]);
});

test('known validation errors keep actionable responses without server logs', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const response = invoiceFailure(new InvoiceInputError('Periksa nama pelanggan.'));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Periksa nama pelanggan.' });
  assert.equal(log.mock.callCount(), 0);
});

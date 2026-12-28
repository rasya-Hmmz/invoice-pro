import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

export function authFixtureEnv() {
  return { NEON_AUTH_COOKIE_SECRET: randomBytes(32).toString('hex') };
}

export async function withAuthFixture(storage, exercise) {
  const users = ['a','b','c'].map((name,i) => ({ id:`00000000-0000-4000-8000-00000000000${i+1}`, aud:'authenticated', role:'authenticated', email:`${name}@example.test`, app_metadata:{}, user_metadata:{}, emailVerified:true, created_at:'2026-01-01T00:00:00Z' }));
  // Local Auth API fixture only. The real SDK, app routes, cookies and SQLite run end-to-end.
  let registered = false, confirmed = false;
  const newcomer = { ...users[0], id:'00000000-0000-4000-8000-000000000004', email:'new@example.test' };
  const auth = createServer(async (request,response) => {
    const url = new URL(request.url,'http://127.0.0.1');
    const send = (status,data,headers={}) => { response.writeHead(status,{'Content-Type':'application/json',...headers}); response.end(JSON.stringify(data)); };
    if (['/email-otp/verify-email','/sign-up/email','/email-otp/send-verification-otp','/sign-out'].includes(url.pathname)) {
      const chunks = []; for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
      if (url.pathname === "/sign-up/email") registered = body.email === "new@example.test" && body.password === "fixture-only-123";
      if (url.pathname === "/email-otp/verify-email") confirmed = registered && body.email === "new@example.test" && body.otp === "123456";
      return send(200, {status:true, success:true});
    }
    if (url.pathname === '/email-otp/request-password-reset' || url.pathname === '/email-otp/reset-password') {
      const chunks = []; for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      if (url.pathname.endsWith('/request-password-reset')) return send(200,{success:true});
      if (body.email === users[0].email && body.otp === '123456' && body.password === 'new-fixture-password') return send(200,{success:true});
      return send(400,{code:'INVALID_OTP'});
    }
    if (url.pathname === '/sign-in/email' && request.method === 'POST') {
      const chunks = []; for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      const user = confirmed && body.email === 'new@example.test' && body.password === 'fixture-only-123'
        ? newcomer : users.find(u => u.email === body.email && body.password === 'fixture-only');
      if (user) return send(200,{user}, {'Set-Cookie':`__Secure-neon-auth.session_token=${user.id}; Path=/; Secure; HttpOnly; SameSite=Lax`});
    }
    if (url.pathname === '/get-session') {
      const id = request.headers.cookie?.match(/neon-auth\.session_token=([^;]+)/)?.[1];
      const user = confirmed && id === newcomer.id ? newcomer : users.find(u => u.id === id);
      return send(200,user ? { user, session:{id:'fixture-session',userId:id,expiresAt:'2035-01-01T00:00:00Z'} } : null);
    }
    send(401,{code:'INVALID_CREDENTIALS'});
  }).listen(0,'127.0.0.1');
  await once(auth,'listening');
  let pg, listener;
  try {
    if (storage === 'public') {
      pg = await PGlite.create();
      for (const migration of ['invoice', 'business-profile', 'item-catalog', 'invoice-create-idempotency', 'invoice-recurring']) {
        await pg.exec(await readFile(new URL(`../sql/${migration}-postgres.sql`, import.meta.url), 'utf8'));
      }
      await pg.exec('CREATE ROLE invoice_runtime LOGIN IN ROLE invoice_app');
      listener = new PGLiteSocketServer({db:pg, port:0, host:'127.0.0.1',maxConnections:1});
      await listener.start();
    }
    await exercise({ ...authFixtureEnv(), NEON_AUTH_BASE_URL:`http://127.0.0.1:${auth.address().port}`, INVOICE_BETA_USERS:users.slice(0,2).map(x=>x.id).join(','), INVOICE_MODE:storage, ...(listener ? { INVOICE_DATABASE_URL:`postgres://invoice_runtime@${listener.getServerConn()}/postgres`, INVOICE_PG_POOL_MAX:'1' } : {}) }, users);
  } finally { await listener?.stop(); await pg?.close(); await new Promise(resolve => auth.close(resolve)); }
}

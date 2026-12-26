import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const accountA = '00000000-0000-4000-8000-000000000001';
const accountB = '00000000-0000-4000-8000-000000000002';

async function migrate(db) {
  for (const file of ['invoice-postgres.sql', 'business-profile-postgres.sql']) {
    await db.exec(await readFile(new URL(`../sql/${file}`, import.meta.url), 'utf8'));
  }
}

test('profile migration isolates rows by account and leaves invoice snapshots unchanged', async () => {
  const db = await PGlite.create();
  try {
    await migrate(db);
    await db.exec('SET ROLE invoice_app; SET search_path = invoice_data, pg_catalog');
    assert.equal((await db.query("SELECT row_security_active('business_profiles') AS active")).rows[0].active, true);
    const scope = id => db.query("SELECT set_config('invoice.owner', $1, false)", [id]);
    await scope(accountA);
    await db.query("INSERT INTO invoices (invoice_number, client_name, sender_name, issue_date, due_date) VALUES ('one', 'Client', 'Snapshot', '2026-12-01', '2026-12-08')");
    await db.query('INSERT INTO business_profiles (sender_name) VALUES ($1)', ['Business A']);
    assert.deepEqual((await db.query('SELECT owner_id, sender_name FROM business_profiles')).rows, [{ owner_id: accountA, sender_name: 'Business A' }]);
    await scope(accountB);
    assert.deepEqual((await db.query('SELECT * FROM business_profiles')).rows, []);
    await assert.rejects(db.query('INSERT INTO business_profiles (owner_id, sender_name) VALUES ($1, $2)', [accountA, 'Wrong owner']), { code: '42501' });
    await db.query('INSERT INTO business_profiles (sender_name) VALUES ($1)', ['Business B']);
    await scope(accountA);
    await db.query("UPDATE business_profiles SET sender_name = 'Updated' ");
    assert.equal((await db.query('SELECT sender_name FROM invoices')).rows[0].sender_name, 'Snapshot');
    await scope(accountB);
    assert.equal((await db.query('SELECT sender_name FROM business_profiles')).rows[0].sender_name, 'Business B');
    await scope('');
    assert.deepEqual((await db.query('SELECT * FROM business_profiles')).rows, []);
  } finally { await db.close(); }
});

test('online profile API is private, explicit, and isolated across account sessions', { timeout: 90000 }, async () => {
  const dir = await mkdtemp(join(process.env.TMPDIR || tmpdir(), 'invoice-profile-'));
  const db = await PGlite.create();
  const auth = createServer((request, response) => {
    const id = request.headers.cookie?.match(/neon-auth\.session_token=([^;]+)/)?.[1];
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify([accountA, accountB].includes(id) ? {
      user: { id, email: 'profile@example.test', emailVerified: true },
      session: { id: 'fixture-session', userId: id, expiresAt: '2035-01-01T00:00:00Z' },
    } : null));
  }).listen(0, '127.0.0.1');
  let postgres, server, closed;
  let log = '';
  try {
    await once(auth, 'listening');
    await migrate(db);
    await db.exec('CREATE ROLE invoice_runtime LOGIN IN ROLE invoice_app');
    postgres = new PGLiteSocketServer({ db, port: 0, host: '127.0.0.1', maxConnections: 1 });
    await postgres.start();
    const probe = createServer().listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const port = probe.address().port;
    await new Promise(resolve => probe.close(resolve));
    const root = `http://127.0.0.1:${port}`;
    const dev = process.env.INVOICE_PROFILE_TEST_DEV === '1';
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', dev ? 'dev' : 'start', '-H', '127.0.0.1', '-p', String(port)], {
      env: { ...process.env, INVOICE_MODE: 'public', VERCEL: '', INVOICE_DB_PATH: join(dir, 'unused.db'), INVOICE_BETA_DB_DIR: '',
        INVOICE_DATABASE_URL: `postgres://invoice_runtime@${postgres.getServerConn()}/postgres`, INVOICE_DATABASE_CA: '', INVOICE_PG_POOL_MAX: '1',
        INVOICE_BETA_ORIGIN: root, NEON_AUTH_BASE_URL: `http://127.0.0.1:${auth.address().port}`, NEON_AUTH_COOKIE_SECRET: 'profile-fixture-only-secret-not-used-elsewhere' },
    });
    closed = new Promise(resolve => server.once('close', resolve));
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(log)), 30000);
      const fail = error => { clearTimeout(timer); reject(error); };
      server.once('error', fail);
      server.once('exit', () => fail(new Error(log)));
      const consume = chunk => { log = (log + chunk).slice(-5000); if (log.includes('Ready')) { clearTimeout(timer); resolve(); } };
      server.stdout.on('data', consume);
      server.stderr.on('data', consume);
    });
    const api = (id, { method = 'GET', profile, origin = root, expected = id, raw } = {}) => fetch(root + '/api/business-profile', {
      method, headers: { origin, ...(id ? { cookie: `__Secure-neon-auth.session_token=${id}`, 'x-invoice-workspace': expected } : {}),
        ...(method === 'PUT' ? { 'content-type': 'application/json' } : {}) },
      body: raw ?? (profile && JSON.stringify(profile)),
    });
    const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGNQAAMGCAUACo4BgWTJSdcAAAAASUVORK5CYII=';
    const profile = { sender_name: '  Studio A  ', sender_address: 'Street', sender_contact: 'Email', sender_logo: logo, payment_info: 'Account 123' };
    const denied = await api();
    assert.equal(denied.status, 401);
    assert.match(denied.headers.get('cache-control'), /private, no-store/);
    assert.equal((await api(accountA, { expected: accountB })).status, 409);
    assert.equal((await api(accountA, { method: 'PUT', origin: 'https://other.example', profile })).status, 403);
    assert.deepEqual(await (await api(accountA)).json(), { profile: null });
    for (const invalid of [{ ...profile, owner_id: accountB }, { ...profile, sender_name: 'x'.repeat(161) }, { ...profile, sender_logo: 'data:image/svg+xml,invalid' }, { ...profile, sender_contact: 'x\0y' }]) {
      assert.equal((await api(accountA, { method: 'PUT', profile: invalid })).status, 400);
    }
    assert.equal((await api(accountA, { method: 'PUT', raw: 'x'.repeat(129 * 1024) })).status, 413);
    const saved = await api(accountA, { method: 'PUT', profile });
    assert.equal(saved.status, 200);
    assert.match(saved.headers.get('cache-control'), /private, no-store/);
    const savedBody = { profile: { ...profile, sender_name: 'Studio A' } };
    assert.deepEqual(await saved.json(), savedBody);
    assert.deepEqual(await (await api(accountA)).json(), savedBody);
    assert.deepEqual(await (await api(accountB)).json(), { profile: null });
    assert.equal((await api(accountB, { method: 'PUT', profile, expected: accountA })).status, 409);
    const cleared = Object.fromEntries(Object.keys(profile).map(key => [key, '']));
    assert.equal((await api(accountA, { method: 'PUT', profile: cleared })).status, 200);
    assert.deepEqual(await (await api(accountA)).json(), { profile: cleared });
    const page = await fetch(root + '/profil-bisnis', { headers: { cookie: `__Secure-neon-auth.session_token=${accountA}; invoice-workspace=${accountA}` } });
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes('Profil akun berlaku di semua perangkat'));
  } catch (error) {
    if (error instanceof TypeError) console.error(log);
    throw error;
  } finally {
    if (server) { server.kill(); await closed; }
    if (postgres) await postgres.stop();
    await db.close();
    await new Promise(resolve => auth.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});

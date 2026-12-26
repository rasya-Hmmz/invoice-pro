import test from 'node:test';
import assert from 'node:assert/strict';
import { postgresConnection } from '../lib/postgres-connection.ts';

test('Neon options retain verified TLS and required channel binding without forwarding raw SSL overrides', () => {
  const c = postgresConnection('postgresql://invoice_runtime:fixture@ep-test-pooler.neon.tech/neondb?sslmode=require&channel_binding=require');
  assert.equal(c.host, 'ep-test-pooler.neon.tech');
  assert.deepEqual(c.ssl, { rejectUnauthorized: true });
  assert.equal(c.enableChannelBinding, true);
  assert.equal(c.connectionString, undefined);
  for (const s of ['sslmode=disable','sslmode=require&sslmode=disable','sslrootcert=/foo','channel_binding=disable','options=-cfoo']) {
    assert.equal(postgresConnection('postgresql://user:fixture@ep-test.neon.tech/neondb?'+s), null);
  }
  assert.equal(postgresConnection('postgres://invoice_runtime@127.0.0.1:1234/postgres').ssl, false);
});

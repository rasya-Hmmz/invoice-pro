import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, type PoolClient } from 'pg';
import { postgresConnection } from './postgres-connection';
import { accountId } from './beta-config';

const storage = new AsyncLocalStorage<PoolClient>();
let pool: Pool | undefined;
export const postgresWorkspace = () => storage.getStore();

export const postgresUrl = () => postgresConnection(process.env.INVOICE_DATABASE_URL, process.env.INVOICE_DATABASE_CA);

export function invoicePool() {
  const options = postgresUrl();
  if (!options) throw new Error('Postgres workspace not configured');
  const max = Number(process.env.INVOICE_PG_POOL_MAX ?? 2);
  if (!pool) {
    pool = new Pool({ ...options, max: Number.isInteger(max) && max >= 1 && max <= 10 ? max : 2, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000 });
    pool.on('error', () => console.error('Idle invoice database connection dropped'));
  }
  return pool;
}

export async function withInvoiceRole<T>(action: (client: PoolClient) => Promise<T>, readOnly = false) {
  const client = await invoicePool().connect();
  let broken = false;
  try {
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    await client.query('SET LOCAL ROLE invoice_app');
    await client.query('SET LOCAL search_path = invoice_data, pg_catalog');
    await client.query("SET LOCAL statement_timeout = '10s'");
    const result = await action(client);
    await client.query(result instanceof Response && result.status >= 400 ? 'ROLLBACK' : 'COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { broken = true; }
    throw error;
  } finally { client.release(broken); }
}

export async function inPostgresWorkspace(id: string, write: boolean, action: () => Response | Promise<Response>) {
  if (!accountId(id)) throw new Error('Invalid workspace');
  return withInvoiceRole(async client => {
    await client.query("SELECT set_config('invoice.owner', $1, true)", [id]);
    if (write) await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 364318))', [id]);
    return storage.run(client, action);
  }, !write);
}

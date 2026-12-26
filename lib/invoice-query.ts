import { getDb } from './db';
import { postgresWorkspace } from './postgres-workspace';
import { mode } from './beta-config';
import { invoiceWorkspace } from './beta-db';

const queues = new Map<string, Promise<void>>();
export async function sqliteRequest<T>(action: () => T | Promise<T>) {
  const key = invoiceWorkspace() ?? 'local';
  const previous = queues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>(resolve => { release = resolve; });
  queues.set(key, next);
  await previous;
  try { return await action(); } finally { release(); if (queues.get(key) === next) queues.delete(key); }
}

type Value = number | string | null;
function sqlForPostgres(sql: string) {
  // Only trusted, static SQL from the store reaches this adapter; values are bound separately.
  let index = 0;
  return sql.replace(/datetime\('now'\)/g, "to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')")
    .replace(/\?/g, () => `$${++index}`);
}

function pgConnection() {
  const client = postgresWorkspace();
  if (mode() === 'public' && !client) throw new Error('Postgres workspace required');
  return client;
}

export function statement(sql: string) {
  const client = pgConnection();
  if (!client) return getDb().prepare(sql);
  const query = sqlForPostgres(sql);
  const clean = (row: Record<string, unknown>) => {
    const result = { ...row };
    delete result.owner_id;
    for (const key of ['item_count','recorded_minor','amount_minor','amount','received']) {
      if (typeof result[key] === 'string') {
        const value = Number(result[key]);
        if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) throw new Error('Invalid database number');
        result[key] = value;
      }
    }
    return result;
  };
  return {
    all: async (...args: Value[]) => (await client.query(query,args)).rows.map(clean),
    get: async (...args: Value[]) => { const row = (await client.query(query,args)).rows[0]; return row ? clean(row) : undefined; },
    run: async (...args: Value[]) => {
      const needsId = /^INSERT INTO invoices\s/i.test(query);
      const result = await client.query(needsId ? query + ' RETURNING id' : query,args);
      return { lastInsertRowid: Number(result.rows[0]?.id ?? 0), changes: result.rowCount ?? 0 };
    },
  };
}

export async function invoiceTransaction<T>(action: () => Promise<T>, write = true): Promise<T> {
  if (pgConnection()) return action(); // Request scope owns commit/rollback in public mode.
  const db = getDb();
  db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
  try { const result = await action(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}

import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { accountId } from './beta-config';

const workspace = new AsyncLocalStorage<string>();

export function betaDataDir() {
  const directory = process.env.INVOICE_BETA_DB_DIR;
  if (!directory || !path.isAbsolute(directory)) return null;
  const root = path.resolve(directory);
  const inside = (parent: string) => {
    const rel = path.relative(parent, root);
    return rel === '' || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`));
  };
  if (inside(path.resolve(process.cwd(), 'db')) || inside(path.resolve(process.cwd(), 'public')) || inside(path.resolve(process.cwd(), '.next'))) return null;
  return root;
}

export function inInvoiceWorkspace<T>(id: string, operation: () => T): T {
  if (!accountId(id)) throw new Error('Invalid invoice workspace');
  return workspace.run(id, operation);
}

export function invoiceWorkspace() { return workspace.getStore(); }

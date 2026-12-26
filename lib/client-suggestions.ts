import { statement } from './invoice-query';
import type { ClientContact } from '../types';

function normalize(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');
}

export async function suggestClients(query: string): Promise<ClientContact[]> {
  const term = normalize(query.slice(0, 254));
  if (term.length < 2) return [];
  const rows = (await statement(`SELECT client_name, COALESCE(client_email, '') AS client_email,
    COALESCE(client_address, '') AS client_address FROM invoices ORDER BY updated_at DESC, id DESC`).all()) as ClientContact[];
  const seen = new Set<string>();
  const matches: ClientContact[] = [];
  for (const row of rows) {
    const name = normalize(row.client_name), email = normalize(row.client_email);
    if (!name || (!name.includes(term) && !email.includes(term))) continue;
    const key = JSON.stringify([name, email || normalize(row.client_address)]);
    if (seen.has(key)) continue;
    seen.add(key);
    matches.push(row);
    if (matches.length === 8) break;
  }
  return matches;
}

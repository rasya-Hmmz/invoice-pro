import type { PoolConfig } from 'pg';

export function postgresConnection(raw: string | undefined, ca?: string): PoolConfig | null {
  try {
    const url = new URL(raw ?? '');
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.username || !url.hostname || url.hash) return null;
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    const keys = new Set<string>();
    for (const [key, value] of url.searchParams) {
      if (keys.has(key) || (key === 'sslmode' ? !['require', 'verify-full'].includes(value) : key === 'channel_binding' ? value !== 'require' : true)) return null;
      keys.add(key);
    }
    const database = decodeURIComponent(url.pathname.slice(1));
    if (!database || (!loopback && !url.password) || (loopback && keys.size)) return null;
    return { host: url.hostname.replace(/^\[|\]$/g, ''), port: Number(url.port || 5432), user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), database,
      ssl: loopback ? false : { rejectUnauthorized: true, ...(ca ? { ca: ca.replace(/\\n/g, '\n') } : {}) }, enableChannelBinding: !loopback };
  } catch { return null; }
}

import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export async function runBeta(overrides, exercise) {
  const dir = await mkdtemp(path.join(process.env.TMPDIR || tmpdir(), 'invoice-beta-'));
  const probe = createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)], { env: { ...process.env, INVOICE_DATABASE_URL: "", INVOICE_DATABASE_CA: "", RESEND_API_KEY: "", NEXT_TELEMETRY_DISABLED: "1", INVOICE_MODE:'beta', INVOICE_DB_PATH:path.join(dir,'local.db'), NEON_AUTH_BASE_URL:'', NEON_AUTH_COOKIE_SECRET:'', INVOICE_BETA_DB_DIR:'', INVOICE_BETA_ORIGIN:`http://127.0.0.1:${port}`, ...overrides, ...(overrides.NEON_AUTH_BASE_URL ? { INVOICE_BETA_DB_DIR:path.join(dir,'accounts') } : {}) } });
  const closed = new Promise(resolve => server.once('close', resolve));
  try {
    const root = await new Promise((resolve, reject) => {
      let log = '';
      const timer = setTimeout(() => reject(new Error(log)), 15000);
      server.once('error', error => { clearTimeout(timer); reject(error); });
      server.once('exit', () => { clearTimeout(timer); reject(new Error(log)); });
      server.stdout.on('data', data => { log += data; const url = log.match(/http:\/\/127\.0\.0\.1:[1-9]\d*/); if (url && log.includes('Ready')) { clearTimeout(timer); resolve(url[0]); } });
    });
    await exercise(root);
  } finally {
    server.kill(); await closed; await rm(dir,{recursive:true,force:true});
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
function renderComponent(path, name, imports = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const exports = {};
  Function('require', 'exports', `${code}\nexports.render = ${name};`)(id => imports[id] ?? (id.startsWith('@/') ? {} : require(id)), exports);
  return async () => renderToStaticMarkup(await exports.render());
}

test('ruang kerja kosong menawarkan profil atau invoice dengan input manual', async () => {
  const page = readFileSync(new URL('../app/(workspace)/ruang-kerja/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /invoices\.length === 0 \? <FirstInvoice \/>/);
  const html = await renderComponent('../components/FirstInvoice.tsx', 'FirstInvoice')();
  assert.match(html, /href="\/profil-bisnis"[^>]*>Isi profil bisnis/);
  assert.match(html, /href="\/invoices\/new"[^>]*>Buat invoice pertama/);
  assert.match(html, /langsung di invoice/i);
});

test('hanya beta menampilkan keterangan undangan di samping tombol masuk', async () => {
  let mode;
  const render = renderComponent('../app/page.tsx', 'PrimaryAction', {
    'next/server': { connection: async () => {} },
    '@/components/NavigationHint': () => null,
    '@/lib/beta-config': { mode: () => mode },
  });
  for (mode of ['beta', 'public', 'local', 'disabled']) {
    const html = await render();
    if (mode === 'public') assert.match(html, /<a(?=[^>]*href="\/demo")(?=[^>]*class="invoice-button primary")[^>]*>Coba demo tanpa daftar<\/a>.*Buat akun gratis/);
    if (mode === 'beta') assert.match(html, /href="\/masuk"[^>]*>Masuk ke akun<\/a>.*undangan/i);
    else assert.doesNotMatch(html, /undangan/i);
  }
});

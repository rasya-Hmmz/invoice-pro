import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './invoice-query' || specifier === './db') {
      return { shortCircuit: true, url: 'data:text/javascript,export const generateInvoiceNumber=()=>{}, invoiceTransaction=fn=>fn(), statement=sql=>({get:()=>({id:1,status:"draft",total:0}),all:()=>[],run:()=>{}})' };
    }
    return next(/^\.\/[-a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context);
  },
});
const { createInvoice, updateInvoice } = await import('../lib/invoice-store.ts');
const { readInvoiceInput, InvoiceInputError } = await import('../lib/invoice-input.ts');
const draft = readInvoiceInput({ client_name: 'Klien', issue_date: '2026-12-01', due_date: '2026-12-02',
  items: [{ description: 'Item', quantity: 1, unit_price: 0 }] });

test('draf nol boleh disimpan, tetapi tidak boleh diterbitkan langsung', async () => {
  assert.equal(draft.total, 0);
  for (const status of ['sent', 'paid']) {
    await assert.rejects(createInvoice({ ...draft, status }, null), InvoiceInputError);
  }
});

test('draf nol tidak boleh ditandai terkirim', async () => {
  await assert.rejects(updateInvoice(1, { status: 'sent' }), InvoiceInputError);
});

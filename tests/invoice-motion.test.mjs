import test from 'node:test';
import assert from 'node:assert/strict';
import { previewScrollBehavior } from '../lib/invoice-motion.ts';

test('pratinjau hanya scroll halus jika perangkat mengizinkan gerakan', () => {
  assert.equal(previewScrollBehavior(query => ({ matches: query === '(prefers-reduced-motion: no-preference)' })), 'smooth');
  assert.equal(previewScrollBehavior(() => ({ matches: false })), 'instant');
  assert.equal(previewScrollBehavior(undefined), 'instant');
});

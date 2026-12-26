import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('.ts') && /^\.\/[\w-]+$/.test(specifier)) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const { watchWorkspaceSession } = await import('../lib/workspace-session.ts');
hooks.deregister();

const id = '00000000-0000-4000-8000-000000000001';
const show = (window, persisted = false) => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));

function setup(t, workspace = id) {
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible', cookie: `invoice-workspace=${id}` });
  const intervals = new Map();
  const timeouts = new Map();
  const requests = [];
  let stale = 0;
  let timer = 0;
  Object.assign(window, {
    setInterval: (callback, delay) => { intervals.set(++timer, { callback, delay }); return timer; },
    clearInterval: key => intervals.delete(key),
    setTimeout: callback => { timeouts.set(++timer, callback); return timer; },
    clearTimeout: key => timeouts.delete(key),
  });
  for (const [key, value] of Object.entries({ window, document })) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  t.mock.method(globalThis, 'fetch', (url, options) => new Promise((resolve, reject) => requests.push({
    url, options, finish: status => resolve({ status }), reject,
  })));
  const cleanup = watchWorkspaceSession(workspace, () => stale++);
  t.after(() => { cleanup?.(); delete globalThis.window; delete globalThis.document; });
  return {
    window, document, requests, cleanup, timeouts, intervals, stale: () => stale,
    visible: value => { document.visibilityState = value ? 'visible' : 'hidden'; document.dispatchEvent(new Event('visibilitychange')); },
    tick: delay => { for (const entry of intervals.values()) if (entry.delay === delay) entry.callback(); },
  };
}

test('workspace checks on focus, BFCache restore, visibility, and visible timer without overlap', async t => {
  const app = setup(t);
  const { window, requests, visible, tick } = app;
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/session/check');
  assert.equal(new Headers(requests[0].options.headers).get('x-invoice-workspace'), id);
  assert.equal(requests[0].options.cache, 'no-store');
  window.dispatchEvent(new Event('focus'));
  assert.equal(requests.length, 1);
  requests[0].finish(204);
  await setImmediate();
  window.dispatchEvent(new Event('focus'));
  assert.equal(requests.length, 2);
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(requests[1].options.signal.aborted, true);
  show(window, true);
  assert.equal(requests.length, 3);
  requests[1].finish(401);
  requests[2].finish(204);
  await setImmediate();
  assert.equal(app.stale(), 0);
  visible(false);
  tick(30_000);
  assert.equal(requests.length, 3);
  visible(true);
  assert.equal(requests.length, 4);
  visible(false);
  assert.equal(requests[3].options.signal.aborted, true);
  visible(true);
  assert.equal(requests.length, 5);
  requests[3].finish(401);
  requests[4].finish(204);
  await setImmediate();
  assert.equal(app.stale(), 0);
  tick(30_000);
  assert.equal(requests.length, 6);
});

test('workspace retries transient failures and locks on verified session denial', async t => {
  const app = setup(t);
  const { window, requests, timeouts } = app;
  requests[0].finish(503);
  await setImmediate();
  window.dispatchEvent(new Event('focus'));
  requests[1].reject(new Error('offline'));
  await setImmediate();
  window.dispatchEvent(new Event('focus'));
  for (const timeout of timeouts.values()) { timeout(); break; }
  assert.equal(requests[2].options.signal.aborted, true);
  assert.equal(app.stale(), 0);
  app.tick(30_000);
  requests[3].finish(401);
  await setImmediate();
  assert.equal(app.stale(), 1);
  window.dispatchEvent(new Event('focus'));
  assert.equal(requests.length, 4);
});

test('workspace still detects cookie changes promptly and cleans up pending work', async t => {
  const app = setup(t);
  app.document.cookie = '';
  app.tick(800);
  assert.equal(app.stale(), 1);
  assert.equal(app.requests[0].options.signal.aborted, true);
  app.cleanup();
  assert.equal(app.intervals.size, 0);
  assert.equal(app.timeouts.size, 0);
  show(app.window, true);
  assert.equal(app.requests.length, 1);
});

test('local mode never checks hosted sessions', t => {
  const app = setup(t, 'local');
  app.window.dispatchEvent(new Event('focus'));
  assert.equal(app.requests.length, 0);
  assert.equal(app.intervals.size, 0);
  assert.equal(app.stale(), 0);
});

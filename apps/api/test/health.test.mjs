import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../dist/app.js';

test('liveness stays available while IAM is disabled', async (context) => {
  const app = await createApp({});
  context.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();

  const health = await fetch(url + '/api/v1/health');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('x-powered-by'), null);
  assert.deepEqual(await health.json(), { status: 'ok' });

  const session = await fetch(url + '/api/v1/auth/session');
  assert.equal(session.status, 503);
  assert.equal(session.headers.get('cache-control'), 'no-store');
  await session.body?.cancel();

  const missing = await fetch(url + '/api/v1/customers');
  assert.equal(missing.status, 404);
  await missing.body?.cancel();
});

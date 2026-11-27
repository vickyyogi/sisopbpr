import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import next from 'next';

test('the built web entry point serves the project title', { timeout: 30000 }, async (context) => {
  const app = next({ dev: false, hostname: '127.0.0.1' });
  context.after(() => app.close());
  await app.prepare();

  const server = createServer(app.getRequestHandler());
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const response = await fetch('http://127.0.0.1:' + server.address().port);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.match(await response.text(), /<h1>BPR-IMS<\/h1>/);
});

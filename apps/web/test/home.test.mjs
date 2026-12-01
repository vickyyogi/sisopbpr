import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import next from 'next';

test('the built web entry point serves the application shell', { timeout: 60000 }, async (context) => {
  const app = next({ dev: false, hostname: '127.0.0.1' });
  context.after(() => app.close());
  await app.prepare();

  const server = createServer(app.getRequestHandler());
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;

  const response = await fetch(base);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-powered-by'), null);
  const home = await response.text();
  assert.match(home, /<h1>BPR-IMS<\/h1>/);

  // Accessible shell: skip link, labelled navigation landmark, and a focusable main target (UI-001)
  assert.match(home, /<a class="skip-link" href="#konten">/);
  assert.match(home, /<nav class="app-nav" aria-label="Navigasi utama">/);
  assert.match(home, /<main id="konten">/);

  for (const [path, heading] of [
    ['/foundation-records', 'Data Sintetis'],
    ['/audit-events', 'Audit'],
  ]) {
    const page = await fetch(base + path);
    assert.equal(page.status, 200);
    assert.match(await page.text(), new RegExp('<h1[^>]*>' + heading + '</h1>'));
  }
});

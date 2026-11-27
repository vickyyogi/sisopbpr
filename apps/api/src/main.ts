import { createApp } from './app.js';

async function main() {
  const app = await createApp();
  await app.listen(3001, '127.0.0.1');
}

void main().catch(() => {
  console.error('The API could not start.');
  process.exitCode = 1;
});

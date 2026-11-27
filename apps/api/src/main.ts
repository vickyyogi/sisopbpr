import { existsSync } from 'node:fs';
import { createApp } from './app.js';

async function main() {
  if (process.env.NODE_ENV !== 'production' && !process.env.IAM_MODE && existsSync('.env.local')) {
    process.loadEnvFile('.env.local');
  }
  const app = await createApp();
  await app.listen(3001, '127.0.0.1');
}

void main().catch(() => {
  console.error('The API could not start.');
  process.exitCode = 1;
});

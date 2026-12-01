// Starts the synthetic OIDC provider and the web/API dev servers together.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
if (!existsSync(join(root, '.secrets', 'demo.env'))) {
  console.error('Jalankan `pnpm demo:setup` lebih dulu.');
  process.exit(1);
}

const provider = spawn(process.execPath, [fileURLToPath(new URL('./dev-oidc-provider.mjs', import.meta.url))], {
  cwd: root,
  stdio: 'inherit',
});
const dev = spawn('pnpm', ['dev'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  provider.kill();
  dev.kill();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
provider.on('exit', (code) => {
  if (code !== 0) stop();
});
dev.on('exit', (code) => {
  stop();
  process.exitCode = code ?? 0;
});

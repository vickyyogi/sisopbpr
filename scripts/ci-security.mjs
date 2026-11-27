import { execFileSync } from 'node:child_process';
import {
  copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';

const gitleaks = 'ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f';
const semgrep = 'docker.io/semgrep/semgrep:1.187.0@sha256:0c8dfa7aa1ca8c50233ec9110e8cd88d139dedd603d56507493f74c6f4b3e062';

const argumentsAfterScript = process.argv.slice(2);
if (argumentsAfterScript.length > 1 || argumentsAfterScript.some((argument) => argument !== '--history')) {
  throw new Error('Usage: node scripts/ci-security.mjs [--history]');
}
const scanHistory = argumentsAfterScript.length === 1;

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' });
}

function scan(source, target, image, args, options = []) {
  execFileSync('docker', [
    'run', '--rm', '--network', 'none',
    '--mount', `type=bind,source=${source},target=${target},readonly`,
    ...options, image, ...args,
  ], { stdio: 'inherit' });
}

const root = realpathSync(git('rev-parse', '--show-toplevel').trim());
const tempRoot = realpathSync(tmpdir());
const snapshot = mkdtempSync(join(tempRoot, 'sisopbpr-ci-'));

try {
  const files = new Set(git('-C', root, 'ls-files', '--cached', '--others', '--exclude-standard', '-z').split('\0'));
  files.delete('');
  for (const file of files) {
    const source = join(root, file);
    if (!existsSync(source) || !lstatSync(source).isFile()) {
      continue;
    }
    const fromRoot = relative(root, realpathSync(source));
    if (fromRoot === '..' || fromRoot.startsWith('..' + sep) || isAbsolute(fromRoot)) {
      throw new Error('Scan source resolves outside the repository.');
    }
    const destination = join(snapshot, file);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(source, destination);
  }

  scan(snapshot, '/scan', gitleaks, ['dir', '--redact=100', '--no-banner', '/scan']);
  if (scanHistory) {
    const gitDirectory = realpathSync(git('-C', root, 'rev-parse', '--absolute-git-dir').trim());
    scan(gitDirectory, '/history', gitleaks,
      ['git', '--redact=100', '--no-banner', '--log-opts=--full-history -m HEAD', '/history'],
      ['--env', 'GIT_DIR=/history', '--env', 'GIT_CONFIG_COUNT=1',
        '--env', 'GIT_CONFIG_KEY_0=safe.directory', '--env', 'GIT_CONFIG_VALUE_0=/history']);
  }
  scan(snapshot, '/scan', semgrep, [
    'scan', '--config', '/scan/.semgrep.yml', '--metrics=off', '--disable-version-check',
    '--error', '--strict', '--disable-nosem', '--no-git-ignore', '/scan',
  ], ['--entrypoint', 'semgrep']);
} finally {
  const resolvedSnapshot = realpathSync(snapshot);
  if (dirname(resolvedSnapshot) !== tempRoot || !basename(resolvedSnapshot).startsWith('sisopbpr-ci-')) {
    throw new Error('Refusing to remove a directory outside the CI temporary workspace.');
  }
  rmSync(resolvedSnapshot, { recursive: true });
}

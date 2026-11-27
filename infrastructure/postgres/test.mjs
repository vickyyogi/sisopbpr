import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('Prisma migrates an empty isolated database with separate database roles', (context) => {
  const secretDirectory = mkdtempSync(join(tmpdir(), 'sisopbpr-db-'));
  const secretFiles = ['bootstrap', 'migrator', 'runtime'];
  const composeFile = fileURLToPath(new URL('./compose.test.yaml', import.meta.url));
  const project = 'sisopbpr-dbtest-' + randomUUID();
  const env = { ...process.env, BPR_IMS_TEST_SECRET_DIRECTORY: secretDirectory };
  const composeArgs = ['compose', '-p', project, '-f', composeFile, '--profile', 'migration'];

  function compose(args, options = {}) {
    return execFileSync('docker', [...composeArgs, ...args], {
      encoding: 'utf8',
      env,
      timeout: 180_000,
      ...options,
    })?.trim();
  }

  function psqlArgs(user, secret, ...args) {
    return ['exec', '-T', 'postgres', 'sh', '-ec',
      'export PGPASSWORD="$(cat "$1")"; shift; exec psql "$@"', 'psql',
      '/run/secrets/' + secret, '-X', '-w', '-h', '127.0.0.1', '-U', user,
      '-d', 'bpr_ims_test', '-qAt', '-v', 'ON_ERROR_STOP=1', ...args];
  }

  function bootstrapQuery(sql) {
    return compose(psqlArgs('bpr_bootstrap', 'postgres_password', '-c', sql));
  }

  function runtimeQuery(sql) {
    return compose(psqlArgs('bpr_runtime', 'runtime_password', '-c', sql));
  }

  context.after(() => {
    try {
      compose(['down', '--timeout', '5', '--rmi', 'local']);
    } finally {
      for (const name of secretFiles) {
        rmSync(join(secretDirectory, name), { force: true });
      }
      rmdirSync(secretDirectory);
    }
  });

  for (const name of secretFiles) {
    writeFileSync(join(secretDirectory, name), randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
  }
  compose(['build', 'migrate'], { timeout: 360_000, stdio: ['ignore', 'inherit', 'inherit'] });
  compose(['up', '--detach', '--wait', '--wait-timeout', '60', 'postgres']);
  const containerId = compose(['ps', '-q', 'postgres']);
  const inspect = execFileSync('docker', ['inspect', '--format', '{{json .HostConfig}}', containerId], {
    encoding: 'utf8',
    timeout: 30_000,
  });
  const hostConfig = JSON.parse(inspect);
  assert.deepEqual(hostConfig.PortBindings ?? {}, {});
  assert.ok(Object.hasOwn(hostConfig.Tmpfs, '/var/lib/postgresql/data'));

  const countTables = `SELECT count(*) FROM pg_catalog.pg_tables
    WHERE schemaname IN ('public', 'foundation_fixture');`;
  assert.equal(bootstrapQuery(countTables), '0');

  const bootstrapSql = readFileSync(new URL('./bootstrap-test.sql', import.meta.url), 'utf8');
  compose(['exec', '-T', 'postgres', 'sh', '-ec', [
    'export PGPASSWORD="$(cat "$POSTGRES_PASSWORD_FILE")";',
    'export BPR_IMS_MIGRATOR_PASSWORD="$(cat /run/secrets/migrator_password)";',
    'export BPR_IMS_RUNTIME_PASSWORD="$(cat /run/secrets/runtime_password)";',
    'exec psql -X -w -h 127.0.0.1 -U "$POSTGRES_USER" -d bpr_ims_test -v ON_ERROR_STOP=1',
  ].join(' ')], { input: bootstrapSql });

  const deploy = ['run', '--rm', '--no-deps', '-T', 'migrate', 'migrate', 'deploy',
    '--config', 'test/fixtures/prisma.config.mjs'];
  const migrationHistory = `SELECT migration_name FROM foundation_fixture._prisma_migrations
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name;`;

  compose(deploy);
  assert.equal(bootstrapQuery(migrationHistory), '20261127000000_create_migration_probe');
  assert.equal(bootstrapQuery(`SELECT tableowner FROM pg_catalog.pg_tables
    WHERE schemaname = 'foundation_fixture' AND tablename = 'migration_probe';`), 'bpr_migrator');

  const insert = `INSERT INTO foundation_fixture.migration_probe VALUES (1, 'synthetic') RETURNING label;`;
  assert.equal(runtimeQuery(insert), 'synthetic');
  assert.equal(runtimeQuery(`SELECT rolcreatedb OR rolcreaterole OR rolsuper
    OR has_database_privilege(current_database(), 'CREATE')
    OR has_database_privilege(current_database(), 'TEMP')
    OR has_schema_privilege('public', 'USAGE')
    OR has_table_privilege('foundation_fixture._prisma_migrations', 'SELECT')
    FROM pg_catalog.pg_roles WHERE rolname = current_user;`), 'f');

  const ddl = psqlArgs('bpr_runtime', 'runtime_password', '-v', 'VERBOSITY=verbose',
    '-c', 'CREATE TABLE foundation_fixture.unauthorized (id integer);');
  const denied = spawnSync('docker', [...composeArgs, ...ddl], { encoding: 'utf8', env, timeout: 30_000 });
  assert.ifError(denied.error);
  assert.equal(denied.status, 1);
  assert.match(denied.stderr, /42501/);

  assert.match(compose(deploy), /No pending migrations to apply/);
  assert.equal(bootstrapQuery(migrationHistory), '20261127000000_create_migration_probe');
  assert.equal(runtimeQuery('SELECT label FROM foundation_fixture.migration_probe WHERE id = 1;'), 'synthetic');
});

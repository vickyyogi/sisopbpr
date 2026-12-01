// One-time/idempotent local trial setup: database, schemas, migrations, synthetic seed, env files.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const pg = createRequire(new URL('../../apps/api/package.json', import.meta.url))('pg');
const prisma = createRequire(new URL('../../packages/database/package.json', import.meta.url)).resolve('prisma/build/index.js');
const migrationConfig = join(root, 'packages/database/iam/prisma.config.mjs');
const apiEnvFile = join(root, 'apps/api/.env.local');
const demoEnvFile = join(root, '.secrets/demo.env');
const oidcPort = process.env.DEMO_OIDC_PORT ?? '8081';
const appOrigin = 'http://127.0.0.1:3000';
const issuer = 'http://127.0.0.1:' + oidcPort + '/demo';
const adminUrl = 'postgresql://bpr_bootstrap:' + readSecret('postgres-dev-password')
  + '@127.0.0.1:55432/bpr_ims_dev';

function readSecret(name) {
  const path = join(root, '.secrets', name);
  if (existsSync(path)) return readFileSync(path, 'utf8').trim();
  const value = randomBytes(32).toString('hex');
  writeFileSync(path, value, { flag: 'wx', mode: 0o600 });
  return value;
}

function compose(args) {
  execFileSync('docker', ['compose', ...args], { cwd: root, stdio: 'inherit', timeout: 180_000 });
}

async function main() {
  console.log('1/5 Menyiapkan berkas secret lokal…');
  const migratorPassword = readSecret('iam-migrator-password');
  const runtimePassword = readSecret('iam-runtime-password');
  readSecret('iam-client-secret');

  console.log('2/5 Menyalakan PostgreSQL development…');
  compose(['up', '-d', '--wait', 'postgres']);

  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    const database = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'bpr_ims_iam'");
    if (database.rowCount === 0) await admin.query('CREATE DATABASE bpr_ims_iam');
    for (const [role, password] of [
      ['bpr_iam_migrator', migratorPassword],
      ['bpr_iam_runtime', runtimePassword],
    ]) {
      const existing = await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
      if (existing.rowCount > 0) continue;
      const { rows } = await admin.query(
        "SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', $1::text, $2::text) AS sql",
        [role, password],
      );
      await admin.query(rows[0].sql);
    }
  } finally {
    await admin.end();
  }

  console.log('3/5 Menyiapkan schema dan hak akses…');
  const iamAdminUrl = 'postgresql://bpr_bootstrap:' + readSecret('postgres-dev-password') + '@127.0.0.1:55432/bpr_ims_iam';
  const owner = new pg.Client({ connectionString: iamAdminUrl });
  await owner.connect();
  try {
    await owner.query('BEGIN');
    await owner.query('REVOKE ALL ON DATABASE bpr_ims_iam FROM PUBLIC');
    await owner.query('GRANT CONNECT ON DATABASE bpr_ims_iam TO bpr_iam_migrator, bpr_iam_runtime');
    await owner.query('REVOKE ALL ON SCHEMA public FROM PUBLIC');
    await owner.query('CREATE SCHEMA IF NOT EXISTS iam_auth AUTHORIZATION bpr_iam_migrator');
    await owner.query('CREATE SCHEMA IF NOT EXISTS audit AUTHORIZATION bpr_iam_migrator');
    await owner.query('GRANT USAGE ON SCHEMA iam_auth, audit TO bpr_iam_runtime');
    await owner.query('COMMIT');
  } finally {
    await owner.end();
  }

  console.log('4/5 Menerapkan migrasi IAM…');
  const output = execFileSync(process.execPath, [prisma, 'migrate', 'deploy', '--config', migrationConfig], {
    env: {
      ...process.env,
      IAM_MIGRATOR_DATABASE_URL: 'postgresql://bpr_iam_migrator:'
        + readSecret('iam-migrator-password') + '@127.0.0.1:55432/bpr_ims_iam',
    },
    encoding: 'utf8',
    timeout: 120_000,
  });
  console.log(output.trim());

  console.log('5/5 Mengisi data sintetis…');
  const migrator = new pg.Client({
    connectionString: 'postgresql://bpr_iam_migrator:' + readSecret('iam-migrator-password')
      + '@127.0.0.1:55432/bpr_ims_iam',
  });
  await migrator.connect();
  try {
    await seed(migrator, issuer);
  } finally {
    await migrator.end();
  }

  if (!existsSync(demoEnvFile)) {
    writeFileSync(demoEnvFile, [
      'DEMO_OIDC_PORT=' + oidcPort,
      'DEMO_APP_ORIGIN=' + appOrigin,
      'DEMO_OIDC_CLIENT_ID=bpr-ims-demo',
      'DEMO_OIDC_CLIENT_SECRET=' + readSecret('iam-client-secret'),
      'DEMO_OIDC_ASSURANCE=demo-mfa',
      '',
    ].join('\n'), { flag: 'wx', mode: 0o600 });
  }
  if (!existsSync(apiEnvFile)) {
    writeFileSync(apiEnvFile, [
      'IAM_MODE=local',
      'IAM_APP_ORIGIN=' + appOrigin,
      'IAM_ISSUER=' + issuer,
      'IAM_CLIENT_ID=bpr-ims-demo',
      'IAM_CLIENT_SECRET=' + readSecret('iam-client-secret'),
      'IAM_DATABASE_URL=postgresql://bpr_iam_runtime:' + readSecret('iam-runtime-password')
        + '@127.0.0.1:55432/bpr_ims_iam',
      'IAM_REQUIRED_ACR=demo-mfa',
      'IAM_TRANSACTION_SECONDS=300',
      'IAM_SESSION_SECONDS=3600',
      '',
    ].join('\n'), { flag: 'wx', mode: 0o600 });
  } else {
    console.log('apps/api/.env.local sudah ada; tidak ditimpa.');
  }

  console.log('\nSiap. Jalankan `pnpm demo`, lalu buka ' + appOrigin);
  console.log('Pilih salah satu peran sintetis pada halaman masuk demo.');
}

async function seed(client, issuer) {
  await client.query(`
    INSERT INTO iam_auth.organization_units (id, code, name, unit_type, active) VALUES
      ('unit-ho', 'HO-PST', 'Kantor Pusat (sintetis)', 'HEAD_OFFICE', true),
      ('unit-bdg', 'BR-BDG', 'Cabang Bandung (sintetis)', 'BRANCH', true),
      ('unit-sby', 'BR-SBY', 'Cabang Surabaya (sintetis)', 'BRANCH', true)
    ON CONFLICT (id) DO NOTHING`);

  const users = [
    ['user-branch', 'demo-branch', 'demo-branch'],
    ['user-head', 'demo-head', 'demo-head'],
    ['user-auditor', 'demo-auditor', 'demo-auditor'],
  ];
  for (const [id, subject, username] of users) {
    await client.query(
      `INSERT INTO iam_auth.users (id, issuer, subject, username, active) VALUES ($1, $2, $3, $4, true)
       ON CONFLICT (id) DO NOTHING`,
      [id, issuer, subject, username],
    );
  }

  await client.query(`
    INSERT INTO iam_auth.user_assignments (id, user_id, organization_unit_id, role_code, scope_mode, active) VALUES
      ('asg-branch', 'user-branch', 'unit-bdg', 'BRANCH_VIEWER', 'ASSIGNED_UNIT', true),
      ('asg-head', 'user-head', 'unit-ho', 'HO_REVIEWER', 'ALL_UNITS', true),
      ('asg-auditor', 'user-auditor', 'unit-ho', 'AUDIT_REVIEWER', 'ALL_UNITS', true)
    ON CONFLICT (id) DO NOTHING`);

  await client.query(`
    INSERT INTO iam_auth.synthetic_branch_records (id, organization_unit_id, reference_code, title) VALUES
      ('rec-bdg-1', 'unit-bdg', 'REF-BDG-001', 'Berkas Cabang Bandung 1 (sintetis)'),
      ('rec-bdg-2', 'unit-bdg', 'REF-BDG-002', 'Berkas Cabang Bandung 2 (sintetis)'),
      ('rec-sby-1', 'unit-sby', 'REF-SBY-001', 'Berkas Cabang Surabaya 1 (sintetis)'),
      ('rec-sby-2', 'unit-sby', 'REF-SBY-002', 'Berkas Cabang Surabaya 2 (sintetis)'),
      ('rec-ho-1', 'unit-ho', 'REF-HO-001', 'Berkas Kantor Pusat 1 (sintetis)')
    ON CONFLICT (id) DO NOTHING`);
}

await main();

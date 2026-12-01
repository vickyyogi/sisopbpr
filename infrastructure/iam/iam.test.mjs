import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../apps/api/dist/app.js';
import { assurance, buildRealm, clientId, realmName, username } from './realm-fixture.mjs';

const pg = createRequire(new URL('../../apps/api/package.json', import.meta.url))('pg');
const prisma = createRequire(new URL('../../packages/database/package.json', import.meta.url)).resolve('prisma/build/index.js');
const randomSecret = () => randomBytes(32).toString('hex');
const migrationConfig = fileURLToPath(new URL('../../packages/database/iam/prisma.config.mjs', import.meta.url));
const authPath = '/api/v1/auth';
const callbackPath = authPath + '/callback';

function totp(secret) {
  const counter = Buffer.alloc(8);
  counter.writeBigInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac('sha1', secret).update(counter).digest();
  return String((mac.readUInt32BE(mac.at(-1) & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return 'http://127.0.0.1:' + server.address().port;
}

async function close(server) {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function waitForDiscovery(issuer) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(issuer + '/.well-known/openid-configuration', { signal: AbortSignal.timeout(3_000) });
      if (response.ok && (await response.json()).issuer === issuer) return;
    } catch {
      // Keycloak is starting.
    }
    await delay(1_000);
  }
  throw new Error('Synthetic Keycloak realm did not become ready.');
}

function keycloakBrowser(issuer) {
  const cookies = new Map();
  const origin = new URL(issuer).origin;

  async function request(url, options = {}) {
    assert.equal(new URL(url).origin, origin);
    const response = await fetch(url, {
      ...options,
      redirect: 'manual',
      headers: {
        ...options.headers,
        cookie: [...cookies].map(([name, value]) => name + '=' + value).join('; '),
      },
    });
    for (const value of response.headers.getSetCookie()) {
      const cookie = value.split(';', 1)[0];
      const separator = cookie.indexOf('=');
      cookies.set(cookie.slice(0, separator), cookie.slice(separator + 1));
    }
    return response;
  }

  return {
    request,
    async submit(response, id, fields) {
      const page = await response.text();
      const form = page.match(new RegExp('<form[^>]*id="' + id + '"[^>]*>', 'i'))?.[0];
      const action = form?.match(/action="([^"]+)"/)?.[1];
      assert.ok(action, 'Expected Keycloak form ' + id);
      return request(new URL(action.replaceAll('&amp;', '&'), response.url), {
        method: 'POST',
        body: new URLSearchParams(fields),
      });
    },
  };
}

async function mockProvider(context) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const second = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let issuer;
  let fault;
  let nonce;
  const server = createServer((request, response) => {
    function json(value) {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(value));
    }
    if (request.url === '/mock/.well-known/openid-configuration') {
      return json({
        issuer,
        authorization_endpoint: issuer + '/authorize',
        token_endpoint: issuer + '/token',
        jwks_uri: issuer + '/jwks',
        end_session_endpoint: issuer + '/logout',
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        token_endpoint_auth_methods_supported: ['client_secret_basic'],
        code_challenge_methods_supported: ['S256'],
      });
    }
    if (request.url === '/mock/jwks') {
      if (fault === 'jwks') { response.writeHead(503).end(); return; }
      return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), alg: 'RS256', kid: 'one', use: 'sig' }] });
    }
    if (request.url === '/mock/token') {
      const now = Math.floor(Date.now() / 1_000);
      const claims = {
        iss: fault === 'issuer' ? issuer + '/wrong' : issuer,
        aud: fault === 'audience' ? 'another-client' : fault === 'authorized-party' ? [clientId, 'other'] : clientId,
        azp: fault === 'authorized-party' ? 'other' : clientId,
        sub: 'synthetic-subject',
        iat: now - (fault === 'expired' ? 300 : 1),
        exp: now + (fault === 'expired' ? -300 : 80),
        nonce: fault === 'nonce' ? 'wrong-nonce' : nonce,
        acr: fault === 'assurance' ? 'low' : assurance,
      };
      const encoded = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
      const payload = encoded({ alg: 'RS256', kid: 'one' }) + '.' + encoded(claims);
      const signature = sign('RSA-SHA256', Buffer.from(payload), fault === 'signature' ? second.privateKey : privateKey);
      return json({ access_token: 'synthetic-access-token', token_type: 'Bearer',
        id_token: payload + '.' + signature.toString('base64url') });
    }
    response.writeHead(404).end();
  });
  issuer = (await listen(server)) + '/mock';
  context.after(() => close(server));
  return {
    issuer,
    choose(scenario, challenge) { fault = scenario; nonce = challenge; },
  };
}

test('OIDC IAM against disposable PostgreSQL and Keycloak', { timeout: 240_000 }, async (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'sisopbpr-iam-'));
  const composeFile = fileURLToPath(new URL('./compose.test.yaml', import.meta.url));
  const project = 'sisopbpr-iamtest-' + randomUUID();
  const env = { ...process.env, BPR_IMS_IAM_TEST_DIRECTORY: directory };
  const postgresPassword = randomSecret();
  const migratorPassword = randomSecret();
  const runtimePassword = randomSecret();
  const clientSecret = randomSecret();
  const password = randomSecret();
  const otpSecret = randomSecret();

  function compose(args, options = {}) {
    return execFileSync('docker', ['compose', '-p', project, '-f', composeFile, ...args], {
      encoding: 'utf8', env, timeout: 120_000, ...options,
    })?.trim();
  }

  context.after(() => {
    try {
      compose(['down', '--timeout', '5', '--volumes']);
    } finally {
      for (const file of ['postgres', 'realm.json']) rmSync(join(directory, file), { force: true });
      rmdirSync(directory);
    }
  });

  const proxy = createServer((request, response) => {
    if (!requestHandler) { response.writeHead(503).end(); return; }
    requestHandler(request, response);
  });
  let requestHandler;
  const origin = await listen(proxy);
  context.after(() => close(proxy));

  writeFileSync(join(directory, 'postgres'), postgresPassword, { mode: 0o600, flag: 'wx' });
  writeFileSync(join(directory, 'realm.json'), JSON.stringify(buildRealm(origin, clientSecret, password, otpSecret)),
    { mode: 0o644, flag: 'wx' });
  compose(['up', '--detach', '--wait', '--wait-timeout', '60', 'postgres', 'keycloak']);
  const databaseAddress = compose(['port', 'postgres', '5432']);
  const providerAddress = compose(['port', 'keycloak', '8080']);
  assert.match(databaseAddress, /^127\.0\.0\.1:\d+$/);
  assert.match(providerAddress, /^127\.0\.0\.1:\d+$/);
  const issuer = 'http://' + providerAddress + '/realms/' + realmName;
  const databaseUrl = (role, secret) => 'postgresql://' + role + ':' + secret + '@' + databaseAddress + '/bpr_ims_iam_test';
  const bootstrap = new pg.Pool({ connectionString: databaseUrl('bpr_bootstrap', postgresPassword) });
  try {
    // psql interpolates values as quoted SQL literals without passing them on the command line.
    const sql = readFileSync(new URL('./bootstrap-test.sql', import.meta.url), 'utf8');
    const input = [
      '\\set migrator_password ' + migratorPassword,
      '\\set runtime_password ' + runtimePassword,
      sql,
    ].join('\n');
    assert.equal((await bootstrap.query(`SELECT count(*) FROM pg_tables
      WHERE schemaname IN ('public', 'iam_auth')`)).rows[0].count, '0');
    compose(['exec', '-T', 'postgres', 'sh', '-ec',
      'export PGPASSWORD="$(cat "$POSTGRES_PASSWORD_FILE")"; exec psql -X -w -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -q -v ON_ERROR_STOP=1'],
    { input });

    function migrate() {
      return execFileSync(process.execPath, [prisma, 'migrate', 'deploy', '--config', migrationConfig], {
        env: { ...env, IAM_MIGRATOR_DATABASE_URL: databaseUrl('bpr_iam_migrator', migratorPassword) },
        encoding: 'utf8', timeout: 60_000,
      });
    }
    const initialMigration = migrate();
    assert.match(initialMigration, /20261127000000_iam_sessions/);
    assert.match(initialMigration, /20261201000000_iam_organization_scope/);
    assert.match(initialMigration, /20261202000000_audit_events/);
    assert.match(migrate(), /No pending migrations to apply/);

    const runtimeUrl = databaseUrl('bpr_iam_runtime', runtimePassword);
    const runtime = new pg.Pool({ connectionString: runtimeUrl });
    try {
      await assert.rejects(runtime.query('CREATE TABLE iam_auth.unauthorized (id integer)'), { code: '42501' });
      await assert.rejects(runtime.query('SELECT * FROM iam_auth._prisma_migrations'), { code: '42501' });
      await assert.rejects(
        runtime.query("INSERT INTO iam_auth.organization_units (id, code, name, unit_type) VALUES ('u1', 'BR-X', 'X', 'BRANCH')"),
        { code: '42501' },
      );
      await assert.rejects(
        runtime.query("INSERT INTO iam_auth.user_assignments (id, user_id, organization_unit_id, role_code, scope_mode) VALUES ('a1', 'u1', 'u1', 'HO_REVIEWER', 'ALL_UNITS')"),
        { code: '42501' },
      );
      // Audit trail is append-only for the runtime role (SEC-FND-03)
      await assert.rejects(runtime.query("UPDATE audit.events SET action = 'auth.logout'"), { code: '42501' });
      await assert.rejects(runtime.query('DELETE FROM audit.events'), { code: '42501' });
      await assert.rejects(runtime.query('TRUNCATE audit.events'), { code: '42501' });
    } finally {
      await runtime.end();
    }

    const authEnv = {
      IAM_MODE: 'local',
      IAM_APP_ORIGIN: origin,
      IAM_CLIENT_ID: clientId,
      IAM_CLIENT_SECRET: clientSecret,
      IAM_DATABASE_URL: runtimeUrl,
      IAM_REQUIRED_ACR: assurance,
      IAM_TRANSACTION_SECONDS: '90',
      IAM_SESSION_SECONDS: '120',
    };

    await waitForDiscovery(issuer);
    const app = await createApp({ ...authEnv, IAM_ISSUER: issuer });
    try {
      await app.init();
      requestHandler = app.getHttpAdapter().getInstance();
      const visit = (path, options = {}) => fetch(new URL(path, origin), { redirect: 'manual', ...options });
      const cookiesFor = (response) => response.headers.getSetCookie().map((value) => value.split(';', 1)[0]);
      const session = (cookie) => visit(authPath + '/session', { headers: { cookie } });

      assert.equal((await session('')).status, 401);
      const login = await visit(authPath + '/login');
      assert.equal(login.status, 303);
      assert.equal(login.headers.get('cache-control'), 'no-store');
      assert.match(login.headers.getSetCookie()[0], /HttpOnly.*SameSite=Lax/i);
      const [pending] = cookiesFor(login);
      const providerLogin = new URL(login.headers.get('location'));
      assert.equal(providerLogin.searchParams.get('code_challenge_method'), 'S256');

      const browser = keycloakBrowser(issuer);
      const form = await browser.request(providerLogin);
      const otpForm = await browser.submit(form, 'kc-form-login', { username, password });
      assert.equal(otpForm.status, 200);
      const credentialRejected = await browser.submit(otpForm, 'kc-otp-login-form', { otp: 'not-a-code' });
      assert.equal(credentialRejected.status, 200);
      assert.equal((await session(pending)).status, 401);
      const callback = await browser.submit(credentialRejected, 'kc-otp-login-form', { otp: totp(otpSecret) });
      assert.ok([302, 303].includes(callback.status), 'Keycloak should issue a callback after TOTP');
      const callbackUrl = new URL(callback.headers.get('location'));
      assert.equal(callbackUrl.origin, origin, 'Expected application callback, received ' + callbackUrl.pathname);
      assert.equal(callbackUrl.pathname, callbackPath);

      const wrongState = new URL(callbackUrl);
      wrongState.searchParams.set('state', 'wrong');
      assert.equal((await visit(wrongState, { headers: { cookie: pending } })).headers.get('location'), '/?auth=failed');
      const results = await Promise.all([
        visit(callbackUrl, { headers: { cookie: pending } }),
        visit(callbackUrl, { headers: { cookie: pending } }),
      ]);
      assert.deepEqual(results.map((response) => response.headers.get('location')).sort(), ['/', '/?auth=failed'].sort());
      const successful = results.find((response) => response.headers.get('location') === '/');
      const sessionCookie = cookiesFor(successful).find((value) => value.startsWith('bpr_dev_session='));
      assert.ok(sessionCookie);

      const profile = await session(sessionCookie);
      assert.equal(profile.status, 200);
      const payload = await profile.json();
      assert.deepEqual(Object.keys(payload).sort(), ['authenticated', 'capabilities', 'csrfToken']);
      assert.equal(payload.authenticated, true);
      assert.deepEqual(payload.capabilities, []);
      const logout = (headers) => visit(authPath + '/logout', { method: 'POST', headers: {
        cookie: sessionCookie, origin, 'x-csrf-token': payload.csrfToken, ...headers,
      } });
      assert.equal((await logout({ origin: 'http://127.0.0.1:1' })).status, 403);
      assert.equal((await logout({ 'x-csrf-token': 'A'.repeat(43) })).status, 403);
      const end = await logout();
      assert.equal(end.status, 200);
      assert.match(end.headers.getSetCookie()[0], /bpr_dev_session=;/);
      const logoutUrl = new URL((await end.json()).logoutUrl);
      assert.equal(logoutUrl.origin, new URL(issuer).origin);
      assert.equal(logoutUrl.searchParams.get('post_logout_redirect_uri'), origin + '/');
      assert.equal((await session(sessionCookie)).status, 401);
    } finally {
      requestHandler = undefined;
      await app.close();
    }

    const provider = await mockProvider(context);
    const negativeApp = await createApp({ ...authEnv, IAM_ISSUER: provider.issuer });
    try {
      await negativeApp.init();
      requestHandler = negativeApp.getHttpAdapter().getInstance();
      async function authenticate(fault, previous) {
        const response = await fetch(origin + authPath + '/login', { redirect: 'manual' });
        assert.equal(response.status, 303);
        const authorization = new URL(response.headers.get('location'));
        provider.choose(fault, authorization.searchParams.get('nonce'));
        const callback = new URL(callbackPath, origin);
        callback.searchParams.set('state', authorization.searchParams.get('state'));
        callback.searchParams.set('code', 'synthetic-code');
                const pending = response.headers.getSetCookie()[0].split(';', 1)[0];
        const cookie = previous ? pending + '; ' + previous : pending;
        return fetch(callback, { redirect: 'manual', headers: { cookie } });
      }

      for (const fault of ['jwks', 'signature', 'nonce', 'issuer', 'audience', 'authorized-party', 'expired', 'assurance']) {
        const response = await authenticate(fault);
        assert.equal(response.headers.get('location'), '/?auth=failed', fault);
        assert.ok(!response.headers.getSetCookie().some((cookie) => cookie.startsWith('bpr_dev_session=')), fault);
      }

      const valid = await authenticate('none');
      assert.equal(valid.headers.get('location'), '/');
      const active = valid.headers.getSetCookie().find((cookie) => cookie.startsWith('bpr_dev_session=')).split(';', 1)[0];
      const recordsPath = '/api/v1/foundation/records';
      const capabilities = async () =>
        (await (await fetch(origin + authPath + '/session', { headers: { cookie: active } })).json()).capabilities;
      assert.equal((await fetch(origin + recordsPath)).status, 401);
      assert.equal((await fetch(origin + recordsPath + '/rec-bdg-1')).status, 401);
      assert.equal((await fetch(origin + recordsPath, { headers: { cookie: active } })).status, 403);

      await bootstrap.query(
        `INSERT INTO iam_auth.organization_units (id, code, name, unit_type, active) VALUES
           ('unit-ho', 'HO-PST', 'Kantor Pusat Sintetis', 'HEAD_OFFICE', true),
           ('unit-bdg', 'BR-BDG', 'Cabang Bandung Sintetis', 'BRANCH', true),
           ('unit-sby', 'BR-SBY', 'Cabang Surabaya Sintetis', 'BRANCH', true),
           ('unit-non', 'BR-NON', 'Cabang Nonaktif Sintetis', 'BRANCH', false);
         INSERT INTO iam_auth.synthetic_branch_records (id, organization_unit_id, reference_code, title) VALUES
           ('rec-bdg-1', 'unit-bdg', 'REF-BDG-001', 'Berkas Cabang Bandung 1'),
           ('rec-bdg-2', 'unit-bdg', 'REF-BDG-002', 'Berkas Cabang Bandung 2'),
           ('rec-sby-1', 'unit-sby', 'REF-SBY-001', 'Berkas Cabang Surabaya 1'),
           ('rec-non-1', 'unit-non', 'REF-NON-001', 'Berkas Cabang Nonaktif 1')`,
      );
      await bootstrap.query(
        'INSERT INTO iam_auth.users (id, issuer, subject, username, active) VALUES ($1, $2, $3, $4, true)',
        ['user-1', provider.issuer, 'synthetic-subject', 'synthetic-user'],
      );
      await bootstrap.query(
        `INSERT INTO iam_auth.user_assignments (id, user_id, organization_unit_id, role_code, scope_mode, active) VALUES
           ('asg-session-only', 'user-1', 'unit-sby', 'SESSION_ONLY', 'ASSIGNED_UNIT', true)`,
      );

      // SESSION_ONLY has no foundation:synthetic_records:read permission (IAM-AC-04)
      assert.equal((await fetch(origin + recordsPath, { headers: { cookie: active } })).status, 403);
      assert.equal((await fetch(origin + recordsPath + '/rec-sby-1', { headers: { cookie: active } })).status, 403);
      // Navigation capabilities mirror granted permissions only (UI-001)
      assert.deepEqual(await capabilities(), []);

      // Invalid ALL_UNITS attached to a BRANCH unit must not grant access
      await bootstrap.query(
        `INSERT INTO iam_auth.user_assignments (id, user_id, organization_unit_id, role_code, scope_mode, active)
         VALUES ('asg-invalid-all', 'user-1', 'unit-sby', 'HO_REVIEWER', 'ALL_UNITS', true)`,
      );
      assert.equal((await fetch(origin + recordsPath, { headers: { cookie: active } })).status, 403);
      await bootstrap.query("DELETE FROM iam_auth.user_assignments WHERE id = 'asg-invalid-all'");

      // Grant BRANCH_VIEWER on BR-BDG while keeping SESSION_ONLY on BR-SBY (dual-assignment isolation, IAM-AC-02 & IAM-AC-03)
      await bootstrap.query(
        `INSERT INTO iam_auth.user_assignments (id, user_id, organization_unit_id, role_code, scope_mode, active)
         VALUES ('asg-bdg-viewer', 'user-1', 'unit-bdg', 'BRANCH_VIEWER', 'ASSIGNED_UNIT', true)`,
      );
      const bdgList = await fetch(origin + recordsPath, { headers: { cookie: active } });
      assert.equal(bdgList.status, 200);
      assert.equal(bdgList.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await capabilities(), ['foundation:synthetic_records:read']);
      assert.deepEqual(await bdgList.json(), {
        items: [
          { id: 'rec-bdg-1', referenceCode: 'REF-BDG-001', title: 'Berkas Cabang Bandung 1', unitCode: 'BR-BDG' },
          { id: 'rec-bdg-2', referenceCode: 'REF-BDG-002', title: 'Berkas Cabang Bandung 2', unitCode: 'BR-BDG' },
        ],
        total: 2,
        scopeUnits: ['BR-BDG'],
      });

      const bdgFiltered = await fetch(origin + recordsPath + '?unitCode=BR-BDG', { headers: { cookie: active } });
      assert.equal(bdgFiltered.status, 200);
      assert.equal((await bdgFiltered.json()).total, 2);

      // Cross-branch filter, inactive branch filter, and invalid filter
      assert.equal((await fetch(origin + recordsPath + '?unitCode=BR-SBY', { headers: { cookie: active } })).status, 403);
      assert.equal((await fetch(origin + recordsPath + '?unitCode=BR-NON', { headers: { cookie: active } })).status, 403);
      assert.equal((await fetch(origin + recordsPath + '?unitCode=bad%20code', { headers: { cookie: active } })).status, 400);

      // Detail within branch vs cross-branch vs inactive vs missing
      const bdgDetail = await fetch(origin + recordsPath + '/rec-bdg-1', { headers: { cookie: active } });
      assert.equal(bdgDetail.status, 200);
      assert.deepEqual(await bdgDetail.json(), {
        id: 'rec-bdg-1', referenceCode: 'REF-BDG-001', title: 'Berkas Cabang Bandung 1', unitCode: 'BR-BDG',
      });
      assert.equal((await fetch(origin + recordsPath + '/rec-sby-1', { headers: { cookie: active } })).status, 403);
      assert.equal((await fetch(origin + recordsPath + '/rec-non-1', { headers: { cookie: active } })).status, 403);
      assert.equal((await fetch(origin + recordsPath + '/rec-missing', { headers: { cookie: active } })).status, 404);
      assert.equal((await fetch(origin + recordsPath + '/bad%20id', { headers: { cookie: active } })).status, 400);

      // Dual-branch assignment (BR-BDG + BR-SBY)
      await bootstrap.query(
        `INSERT INTO iam_auth.user_assignments (id, user_id, organization_unit_id, role_code, scope_mode, active)
         VALUES ('asg-sby-viewer', 'user-1', 'unit-sby', 'BRANCH_VIEWER', 'ASSIGNED_UNIT', true)`,
      );
      const dualList = await (await fetch(origin + recordsPath, { headers: { cookie: active } })).json();
      assert.equal(dualList.total, 3);
      assert.deepEqual(dualList.scopeUnits, ['BR-BDG', 'BR-SBY']);
      const sbyNarrowed = await (await fetch(origin + recordsPath + '?unitCode=BR-SBY', { headers: { cookie: active } })).json();
      assert.equal(sbyNarrowed.total, 1);
      assert.deepEqual(sbyNarrowed.scopeUnits, ['BR-SBY']);
      assert.equal((await fetch(origin + recordsPath + '/rec-sby-1', { headers: { cookie: active } })).status, 200);

      // Head Office ALL_UNITS scope excludes inactive units
      await bootstrap.query("UPDATE iam_auth.user_assignments SET active = false WHERE id IN ('asg-bdg-viewer', 'asg-sby-viewer')");
      await bootstrap.query(
        `INSERT INTO iam_auth.user_assignments (id, user_id, organization_unit_id, role_code, scope_mode, active)
         VALUES ('asg-ho-reviewer', 'user-1', 'unit-ho', 'HO_REVIEWER', 'ALL_UNITS', true)`,
      );
      const hoList = await (await fetch(origin + recordsPath, { headers: { cookie: active } })).json();
      assert.equal(hoList.total, 3);
      assert.deepEqual(hoList.scopeUnits, ['BR-BDG', 'BR-SBY', 'HO-PST']);
      assert.equal((await fetch(origin + recordsPath + '/rec-non-1', { headers: { cookie: active } })).status, 403);

      // IAM-003 defense-in-depth: user deactivation and seat revocation remain effective while session is valid
      await bootstrap.query("UPDATE iam_auth.user_assignments SET active = false WHERE id = 'asg-ho-reviewer'");
      assert.equal((await fetch(origin + recordsPath, { headers: { cookie: active } })).status, 403);
      assert.equal((await fetch(origin + recordsPath + '/rec-bdg-1', { headers: { cookie: active } })).status, 403);
      await bootstrap.query("UPDATE iam_auth.user_assignments SET active = true WHERE id = 'asg-ho-reviewer'");
      assert.equal((await fetch(origin + recordsPath, { headers: { cookie: active } })).status, 200);
      await bootstrap.query("UPDATE iam_auth.users SET active = false WHERE id = 'user-1'");
      assert.equal((await fetch(origin + recordsPath, { headers: { cookie: active } })).status, 403);
      await bootstrap.query("UPDATE iam_auth.users SET active = true WHERE id = 'user-1'");

      // Immediate revocation while session remains valid: assignment revocation and user deactivation (IAM-AC-05)
      await bootstrap.query("UPDATE iam_auth.user_assignments SET active = false WHERE id = 'asg-ho-reviewer'");
      assert.equal((await fetch(origin + recordsPath, { headers: { cookie: active } })).status, 403);
      assert.equal((await fetch(origin + recordsPath + '/rec-bdg-1', { headers: { cookie: active } })).status, 403);

      await bootstrap.query("UPDATE iam_auth.user_assignments SET active = true WHERE id = 'asg-ho-reviewer'");
      assert.equal((await fetch(origin + recordsPath, { headers: { cookie: active } })).status, 200);
      await bootstrap.query("UPDATE iam_auth.users SET active = false WHERE id = 'user-1'");
      assert.equal((await fetch(origin + recordsPath, { headers: { cookie: active } })).status, 403);
      assert.equal((await fetch(origin + recordsPath + '/rec-bdg-1', { headers: { cookie: active } })).status, 403);

      // AUDLOG-001: append-only audit trail with correlation ID and scoped reader
      await bootstrap.query("UPDATE iam_auth.users SET active = true WHERE id = 'user-1'");
      const auditPath = '/api/v1/audit/events';
      assert.equal((await fetch(origin + auditPath)).status, 401);
      assert.equal((await fetch(origin + auditPath, { headers: { cookie: active } })).status, 403);

      const correlation = 'trace-correlation-0001';
      const traced = await fetch(origin + recordsPath, { headers: { cookie: active, 'x-correlation-id': correlation } });
      assert.equal(traced.status, 200);
      assert.equal(traced.headers.get('x-correlation-id'), correlation);
      const generated = await fetch(origin + recordsPath, { headers: { cookie: active, 'x-correlation-id': 'bad' } });
      assert.equal(generated.headers.get('x-correlation-id')?.length, 36);

      // Branch auditor only sees its own branch events
      await bootstrap.query(
        `INSERT INTO iam_auth.user_assignments (id, user_id, organization_unit_id, role_code, scope_mode, active)
         VALUES ('asg-audit-sby', 'user-1', 'unit-sby', 'AUDIT_REVIEWER', 'ASSIGNED_UNIT', true)`,
      );
      const branchAudit = await fetch(origin + auditPath, { headers: { cookie: active } });
      assert.equal(branchAudit.status, 200);
      assert.equal(branchAudit.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await capabilities(), ['foundation:synthetic_records:read', 'audit:events:read']);
      const branchEvents = (await branchAudit.json()).items;
      assert.ok(branchEvents.length > 0);
      assert.ok(branchEvents.every((event) => event.organizationUnitId === 'unit-sby'));
      assert.ok(branchEvents.some((event) => event.action === 'foundation.records.denied'));
      assert.deepEqual(Object.keys(branchEvents[0]).sort(),
        ['action', 'actorSubject', 'correlationId', 'createdAt', 'entityId', 'entityType', 'organizationUnitId', 'outcome']);

      // Head Office auditor reaches branch reads, filter matches, and system-level auth events
      await bootstrap.query("UPDATE iam_auth.user_assignments SET active = false WHERE id = 'asg-audit-sby'");
      await bootstrap.query(
        `INSERT INTO iam_auth.user_assignments (id, user_id, organization_unit_id, role_code, scope_mode, active)
         VALUES ('asg-audit-ho', 'user-1', 'unit-ho', 'AUDIT_REVIEWER', 'ALL_UNITS', true)`,
      );
      const tracedEvents = (await (await fetch(origin + auditPath + '?correlationId=' + correlation,
        { headers: { cookie: active } })).json()).items;
      assert.ok(tracedEvents.length > 0);
      assert.ok(tracedEvents.every((event) => event.correlationId === correlation));
      assert.ok(tracedEvents.some((event) => event.action === 'foundation.records.read' && event.outcome === 'SUCCESS'));

      const allEvents = (await (await fetch(origin + auditPath, { headers: { cookie: active } })).json()).items;
      assert.ok(allEvents.some((event) => event.action === 'auth.login_succeeded' && event.organizationUnitId === null));
      assert.ok(allEvents.some((event) => event.action === 'auth.logout'));

      // Filters are allowlisted and validation rejects unknown values
      assert.equal((await fetch(origin + auditPath + '?correlationId=bad', { headers: { cookie: active } })).status, 400);
      assert.equal((await fetch(origin + auditPath + '?action=eval', { headers: { cookie: active } })).status, 400);
      assert.equal((await fetch(origin + auditPath + '?action=auth.logout', { headers: { cookie: active } })).status, 200);

      const repeated = await authenticate('none', active);
      assert.equal(repeated.headers.get('location'), '/');
      const replacement = repeated.headers.getSetCookie().find((cookie) => cookie.startsWith('bpr_dev_session=')).split(';', 1)[0];
      assert.notEqual(replacement, active);
      assert.equal((await fetch(origin + authPath + '/session', { headers: { cookie: active } })).status, 401);
      await bootstrap.query(`UPDATE iam_auth.sessions SET expires_at = now() - interval '1 second'
        WHERE subject = 'synthetic-subject'`);
      assert.equal((await fetch(origin + authPath + '/session', { headers: { cookie: replacement } })).status, 401);
    } finally {
      requestHandler = undefined;
      await negativeApp.close();
    }

    await assert.rejects(createApp({ ...authEnv, IAM_ISSUER: 'https://invalid.example.test' }), /Invalid IAM configuration/);
    await assert.rejects(createApp({
      ...authEnv, IAM_ISSUER: issuer, IAM_DATABASE_URL: runtimeUrl + '?host=outside.example.invalid',
    }), /Invalid IAM configuration/);
    const failedApp = await createApp({ ...authEnv, IAM_ISSUER: origin + '/unavailable' });
    await assert.rejects(failedApp.init(), /Could not initialize IAM/);
  } finally {
    await bootstrap.end();
  }
});

// Synthetic OIDC provider for local trials only. Never use outside 127.0.0.1.
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const envFile = join(root, '.secrets', 'demo.env');
if (!existsSync(envFile)) {
  console.error('Jalankan `pnpm demo:setup` lebih dulu.');
  process.exit(1);
}
process.loadEnvFile(envFile);

const port = Number(process.env.DEMO_OIDC_PORT);
const clientId = process.env.DEMO_OIDC_CLIENT_ID;
const clientSecret = process.env.DEMO_OIDC_CLIENT_SECRET;
const assurance = process.env.DEMO_OIDC_ASSURANCE;
const appOrigin = process.env.DEMO_APP_ORIGIN;
const callbackUrl = appOrigin + '/api/v1/auth/callback';
const issuer = 'http://127.0.0.1:' + port + '/demo';

const users = [
  { sub: 'demo-branch', label: 'Staf Cabang Bandung', detail: 'BRANCH_VIEWER · BR-BDG' },
  { sub: 'demo-head', label: 'Reviewer Kantor Pusat', detail: 'HO_REVIEWER · semua unit' },
  { sub: 'demo-auditor', label: 'Auditor Internal', detail: 'AUDIT_REVIEWER · semua unit + audit' },
];

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const codes = new Map();
const base64url = (value) => Buffer.from(value).toString('base64url');

function json(response, value, status = 200) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(value));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > 8_192) reject(new Error('Body too large'));
    });
    request.on('end', () => resolve(body));
    request.on('error', reject);
  });
}

function clientCredentials(request, form) {
  const header = request.headers.authorization ?? '';
  if (header.startsWith('Basic ')) {
    const decoded = Buffer.from(header.slice(6), 'base64').toString();
    const separator = decoded.indexOf(':');
    // OAuth 2.0 form encoding is applied before Basic base64, so decode each part.
    return {
      id: decodeURIComponent(decoded.slice(0, separator)),
      secret: decodeURIComponent(decoded.slice(separator + 1)),
    };
  }
  return { id: form.get('client_id'), secret: form.get('client_secret') };
}

function chooser(url) {
  const options = users.map((user) => {
    const target = new URL(url.href);
    target.searchParams.set('user', user.sub);
    return '<li><a href="' + (target.pathname + target.search).replaceAll('&', '&amp;').replaceAll('"', '&quot;') + '">'
      + '<strong>' + user.label + '</strong><span>' + user.detail + '</span></a></li>';
  }).join('');
  return '<!doctype html><html lang="id"><meta charset="utf-8"><title>Masuk demo BPR-IMS</title>'
    + '<body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#142b3b">'
    + '<h1>Masuk demo BPR-IMS</h1><p>Pilih peran sintetis. Tidak ada kredensial nyata.</p>'
    + '<ul style="display:grid;gap:.75rem;padding:0;list-style:none">' + options + '</ul>'
    + '<style>a{display:grid;gap:.25rem;padding:1rem;border:1px solid #d7dee7;border-radius:.375rem;'
    + 'text-decoration:none;color:#21654f}span{color:#55637a;font-size:.875rem}</style></body></html>';
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, issuer);

  if (url.pathname === '/demo/.well-known/openid-configuration') {
    return json(response, {
      issuer,
      authorization_endpoint: issuer + '/authorize',
      token_endpoint: issuer + '/token',
      jwks_uri: issuer + '/jwks',
      end_session_endpoint: issuer + '/logout',
      response_types_supported: ['code'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256'],
      token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
      code_challenge_methods_supported: ['S256'],
    });
  }

  if (url.pathname === '/demo/jwks') {
    return json(response, { keys: [{ ...publicKey.export({ format: 'jwk' }), alg: 'RS256', kid: 'demo', use: 'sig' }] });
  }

  if (url.pathname === '/demo/authorize') {
    const params = url.searchParams;
    const valid = params.get('client_id') === clientId
      && params.get('response_type') === 'code'
      && params.get('redirect_uri') === callbackUrl
      && params.get('code_challenge_method') === 'S256'
      && params.get('code_challenge')?.length > 0;
    if (!valid) {
      response.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      return response.end('Permintaan otorisasi demo tidak valid.');
    }
    const user = users.find((candidate) => candidate.sub === params.get('user'));
    if (!user) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return response.end(chooser(url));
    }
    const code = randomUUID();
    codes.set(code, {
      sub: user.sub,
      nonce: params.get('nonce'),
      challenge: params.get('code_challenge'),
      redirectUri: params.get('redirect_uri'),
    });
    const destination = new URL(params.get('redirect_uri'));
    destination.searchParams.set('code', code);
    if (params.get('state')) destination.searchParams.set('state', params.get('state'));
    response.writeHead(302, { location: destination.href });
    return response.end();
  }

  if (url.pathname === '/demo/token' && request.method === 'POST') {
    const form = new URLSearchParams(await readBody(request));
    const credentials = clientCredentials(request, form);
    if (credentials.id !== clientId || credentials.secret !== clientSecret) {
      return json(response, { error: 'invalid_client' }, 401);
    }
    if (form.get('grant_type') !== 'authorization_code') {
      return json(response, { error: 'unsupported_grant_type' }, 400);
    }
    const code = codes.get(form.get('code'));
    codes.delete(form.get('code'));
    if (!code || code.redirectUri !== form.get('redirect_uri')) {
      return json(response, { error: 'invalid_grant' }, 400);
    }
    const verifier = form.get('code_verifier') ?? '';
    if (base64url(createHash('sha256').update(verifier).digest()) !== code.challenge) {
      return json(response, { error: 'invalid_grant' }, 400);
    }
    const now = Math.floor(Date.now() / 1_000);
    const claims = {
      iss: issuer, aud: clientId, azp: clientId, sub: code.sub,
      iat: now, exp: now + 600, nonce: code.nonce, acr: assurance,
    };
    const payload = base64url(JSON.stringify({ alg: 'RS256', kid: 'demo' })) + '.' + base64url(JSON.stringify(claims));
    const signature = sign('RSA-SHA256', Buffer.from(payload), privateKey).toString('base64url');
    return json(response, {
      access_token: 'demo-access-token', token_type: 'Bearer', expires_in: 600,
      id_token: payload + '.' + signature,
    });
  }

  if (url.pathname === '/demo/logout') {
    const target = url.searchParams.get('post_logout_redirect_uri');
    response.writeHead(302, { location: target?.startsWith(appOrigin + '/') ? target : appOrigin + '/' });
    return response.end();
  }

  response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  response.end('Tidak ditemukan.');
});

server.listen(port, '127.0.0.1', () => {
  console.log('Provider OIDC demo aktif di ' + issuer);
});

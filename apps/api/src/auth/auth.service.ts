import { createHash, randomBytes } from 'node:crypto';
import { ForbiddenException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as oidc from 'openid-client';
import { Pool } from 'pg';
import { AUTH_CONFIG } from './auth.config.js';
import type { AuthConfig } from './auth.config.js';
import { AuthStore } from './auth.store.js';

const callbackPath = '/api/v1/auth/callback';
const newHandle = () => randomBytes(32).toString('base64url');
const hash = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService implements OnModuleInit, OnModuleDestroy {
  private environment?: { provider: oidc.Configuration; store: AuthStore; pool: Pool };
  private cleanup?: ReturnType<typeof setInterval>;

  constructor(@Inject(AUTH_CONFIG) readonly config: AuthConfig | null) {}

  async onModuleInit() {
    if (!this.config) return;
    const config = this.config;
    const pool = new Pool({
      connectionString: config.databaseUrl,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 5_000,
    });
    pool.on('error', () => console.warn('An idle IAM database connection failed.'));
    try {
      const provider = await oidc.discovery(config.issuer, config.clientId, {
        id_token_signed_response_alg: 'RS256',
      }, oidc.ClientSecretBasic(config.clientSecret), {
        timeout: 8,
        execute: config.local ? [oidc.allowInsecureRequests] : [],
      });

      const metadata = provider.serverMetadata();
      const endpoints = [metadata.authorization_endpoint, metadata.token_endpoint, metadata.jwks_uri];
      if (metadata.end_session_endpoint) endpoints.push(metadata.end_session_endpoint);
      if (endpoints.some((endpoint) => {
        if (!endpoint) return true;
        const url = new URL(endpoint);
        return url.origin !== config.issuer.origin || Boolean(url.username || url.password || url.hash);
      })) throw new Error();

      oidc.enableNonRepudiationChecks(provider);
      await pool.query('SELECT handle_hash FROM iam_auth.sessions LIMIT 0');
      const store = new AuthStore(pool);
      this.environment = { provider, store, pool };
      this.cleanup = setInterval(() => {
        void store.pruneExpired().catch(() => console.warn('IAM expiry cleanup failed.'));
      }, 60_000);
      this.cleanup.unref();
    } catch {
      await pool.end().catch(() => undefined);
      throw new Error('Could not initialize IAM. Check OIDC discovery and the session database.');
    }
  }

  async onModuleDestroy() {
    clearInterval(this.cleanup);
    await this.environment?.pool.end();
  }

  private ready() {
    if (!this.environment || !this.config) throw new ServiceUnavailableException('Authentication unavailable');
    return { ...this.environment, config: this.config };
  }

  async beginLogin() {
    const { provider, store, config } = this.ready();
    const handle = newHandle();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const verifier = oidc.randomPKCECodeVerifier();
    const redirect = oidc.buildAuthorizationUrl(provider, {
      redirect_uri: new URL(callbackPath, config.origin).href,
      scope: 'openid',
      state,
      nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
      acr_values: config.assurance,
    });
    await store.addLogin(hash(handle), hash(state), { nonce, verifier }, new Date(Date.now() + config.transactionSeconds * 1_000));
    return { handle, redirect };
  }

  async callback(handle: string | undefined, previous: string | undefined, query: string) {
    const { provider, store, config } = this.ready();
    const callback = new URL(callbackPath, config.origin);
    callback.search = query;
    const states = callback.searchParams.getAll('state');
    if (!handle || states.length !== 1 || !states[0] || states[0].length > 256) return null;
    const transaction = await store.consumeLogin(hash(handle), hash(states[0]));
    if (!transaction) return null;

    let claims;
    try {
      const tokens = await oidc.authorizationCodeGrant(provider, callback, {
        expectedState: states[0],
        expectedNonce: transaction.nonce,
        pkceCodeVerifier: transaction.verifier,
        idTokenExpected: true,
      });
      claims = tokens.claims();
    } catch {
      return null;
    }

    if (!claims || claims.acr !== config.assurance || typeof claims.sub !== 'string' || !claims.sub ||
      (claims.azp !== undefined && claims.azp !== config.clientId) ||
      (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== config.clientId)) return null;
    const now = Date.now();
    const ttl = Math.min(config.sessionSeconds, Math.floor((claims.exp * 1_000 - now) / 1_000));
    if (!Number.isFinite(ttl) || ttl <= 0) return null;
    const session = newHandle();
    await store.replaceSession(previous ? hash(previous) : null, hash(session), claims.iss, claims.sub, newHandle(),
      new Date(now + ttl * 1_000));
    return { session, ttl };
  }

  async session(handle: string | undefined) {
    if (!this.environment) throw new ServiceUnavailableException('Authentication unavailable');
    if (!handle) throw new UnauthorizedException();
    const session = await this.environment.store.getSession(hash(handle));
    if (!session) throw new UnauthorizedException();
    return { authenticated: true, csrfToken: session.csrf_token };
  }

  async logout(handle: string | undefined, origin: string | undefined, csrf: string | undefined) {
    const { provider, store, config } = this.ready();
    if (origin !== config.origin.origin || !csrf || !/^[A-Za-z0-9_-]{43}$/.test(csrf)) throw new ForbiddenException();
    if (!handle) throw new UnauthorizedException();
    if (!await store.deleteSession(hash(handle), csrf)) {
      if (await store.getSession(hash(handle))) throw new ForbiddenException();
      throw new UnauthorizedException();
    }
    const destination = provider.serverMetadata().end_session_endpoint
      ? oidc.buildEndSessionUrl(provider, {
        client_id: config.clientId,
        post_logout_redirect_uri: new URL('/', config.origin).href,
      }).href
      : '/';
    return { logoutUrl: destination };
  }
}

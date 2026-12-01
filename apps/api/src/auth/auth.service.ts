import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException,
  ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as oidc from 'openid-client';
import { Pool } from 'pg';
import { AUTH_CONFIG } from './auth.config.js';
import type { AuthConfig } from './auth.config.js';
import { AuthStore } from './auth.store.js';
import type { AuditEventInput } from './auth.store.js';
import {
  assertRecordUnitScope, AUDIT_ACTIONS, evaluatePermissionScope, narrowScopeUnits, resolveCapabilities,
} from './permissions.js';
import type { PermissionCode, ScopeUnit } from './permissions.js';

const callbackPath = '/api/v1/auth/callback';
const newHandle = () => randomBytes(32).toString('base64url');
const hash = (value: string) => createHash('sha256').update(value).digest('hex');

export interface AuthorizedScope {
  issuer: string;
  subject: string;
  permission: PermissionCode;
  units: ScopeUnit[];
  allUnits: boolean;
}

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
      await pool.query(
        'SELECT s.handle_hash, r.id, e.id FROM iam_auth.sessions s LEFT JOIN iam_auth.synthetic_branch_records r ON false LEFT JOIN audit.events e ON false LIMIT 0',
      );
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

  async callback(handle: string | undefined, previous: string | undefined, query: string, correlationId: string) {
    const result = await this.completeCallback(handle, previous, query);
    if (!result) {
      await this.audit({ correlationId, action: 'auth.session_rejected', entityType: 'SESSION', outcome: 'DENIED' });
      return null;
    }
    await this.audit({
      correlationId, action: 'auth.login_succeeded', entityType: 'SESSION', outcome: 'SUCCESS',
      actorIssuer: result.issuer, actorSubject: result.subject,
    });
    return { session: result.session, ttl: result.ttl };
  }

  private async completeCallback(handle: string | undefined, previous: string | undefined, query: string) {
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
    return { session, ttl, issuer: claims.iss, subject: claims.sub };
  }

  async session(handle: string | undefined, correlationId: string) {
    if (!this.environment) throw new ServiceUnavailableException('Authentication unavailable');
    if (!handle) throw new UnauthorizedException();
    const { store } = this.environment;
    const session = await store.getSession(hash(handle));
    if (!session) {
      await this.audit({ correlationId, action: 'auth.session_rejected', entityType: 'SESSION', outcome: 'DENIED' });
      throw new UnauthorizedException();
    }
    const assignments = await store.getActiveAssignments(session.issuer, session.subject);
    const activeUnits = assignments.some((row) => row.scope_mode === 'ALL_UNITS' && row.unit_type === 'HEAD_OFFICE')
      ? await store.getActiveUnits()
      : [];
    return {
      authenticated: true,
      csrfToken: session.csrf_token,
      capabilities: resolveCapabilities(assignments, activeUnits),
    };
  }

  async logout(handle: string | undefined, origin: string | undefined, csrf: string | undefined, correlationId: string) {
    const { provider, store, config } = this.ready();
    if (origin !== config.origin.origin || !csrf || !/^[A-Za-z0-9_-]{43}$/.test(csrf)) throw new ForbiddenException();
    if (!handle) throw new UnauthorizedException();
    const ended = await store.deleteSession(hash(handle), csrf);
    if (!ended) {
      if (await store.getSession(hash(handle))) throw new ForbiddenException();
      throw new UnauthorizedException();
    }
    await this.audit({
      correlationId, action: 'auth.logout', entityType: 'SESSION', outcome: 'SUCCESS',
      actorIssuer: ended.issuer, actorSubject: ended.subject,
    });
    const destination = provider.serverMetadata().end_session_endpoint
      ? oidc.buildEndSessionUrl(provider, {
        client_id: config.clientId,
        post_logout_redirect_uri: new URL('/', config.origin).href,
      }).href
      : '/';
    return { logoutUrl: destination };
  }

  private async audit(event: AuditEventInput) {
    if (!this.environment) return;
    try {
      await this.environment.store.addAuditEvent(event);
    } catch {
      // ponytail: audit write is best effort at G1; fail-closed writes need the outbox design in a later gate.
      console.warn('Audit event could not be written.');
    }
  }

  async authorizeRequest(handle: string | undefined, requiredPermission: string | undefined): Promise<AuthorizedScope> {
    const { store } = this.ready();
    if (!handle) throw new UnauthorizedException();
    const session = await store.getSession(hash(handle));
    if (!session) throw new UnauthorizedException();
    const assignments = await store.getActiveAssignments(session.issuer, session.subject);
    const activeUnits = assignments.some((row) => row.scope_mode === 'ALL_UNITS' && row.unit_type === 'HEAD_OFFICE')
      ? await store.getActiveUnits()
      : [];
    const decision = evaluatePermissionScope(assignments, activeUnits, requiredPermission);
    if (!decision.allowed) throw new ForbiddenException();
    return {
      issuer: session.issuer,
      subject: session.subject,
      permission: decision.permission,
      units: decision.units,
      allUnits: decision.allUnits,
    };
  }

  async listFoundationRecords(scope: AuthorizedScope, unitCode: unknown, correlationId: string) {
    const { store } = this.ready();
    let selected: ScopeUnit[];
    try {
      selected = narrowScopeUnits(scope.units, unitCode);
    } catch (error) {
      const requested = typeof unitCode === 'string' && /^[A-Z0-9_-]{2,32}$/.test(unitCode)
        ? await store.getUnitByCode(unitCode)
        : undefined;
      await this.audit({
        correlationId, action: 'foundation.records.denied', entityType: 'RECORD', outcome: 'DENIED',
        actorIssuer: scope.issuer, actorSubject: scope.subject, organizationUnitId: requested?.unit_id,
      });
      throw error;
    }
    const items = await store.listRecords(selected.map((unit) => unit.unit_id));
    for (const unit of selected) {
      await this.audit({
        correlationId, action: 'foundation.records.read', entityType: 'RECORD', outcome: 'SUCCESS',
        actorIssuer: scope.issuer, actorSubject: scope.subject, organizationUnitId: unit.unit_id,
      });
    }
    return { items, total: items.length, scopeUnits: selected.map((unit) => unit.unit_code) };
  }

  async getFoundationRecord(scope: AuthorizedScope, id: string, correlationId: string) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new BadRequestException('Invalid record ID');
    const { store } = this.ready();
    const record = await store.getRecord(id);
    if (!record) throw new NotFoundException();
    try {
      assertRecordUnitScope(scope.units, record.unitId);
    } catch (error) {
      await this.audit({
        correlationId, action: 'foundation.records.denied', entityType: 'RECORD', outcome: 'DENIED',
        actorIssuer: scope.issuer, actorSubject: scope.subject, entityId: record.id,
        organizationUnitId: record.unitId,
      });
      throw error;
    }
    await this.audit({
      correlationId, action: 'foundation.records.read', entityType: 'RECORD', outcome: 'SUCCESS',
      actorIssuer: scope.issuer, actorSubject: scope.subject, entityId: record.id,
      organizationUnitId: record.unitId,
    });
    return { id: record.id, referenceCode: record.referenceCode, title: record.title, unitCode: record.unitCode };
  }

  async listAuditEvents(scope: AuthorizedScope, filter: { correlationId?: unknown; action?: unknown }) {
    if (filter.correlationId !== undefined &&
      (typeof filter.correlationId !== 'string' || !/^[A-Za-z0-9._-]{8,64}$/.test(filter.correlationId))) {
      throw new BadRequestException('Invalid correlationId filter');
    }
    if (filter.action !== undefined &&
      (typeof filter.action !== 'string' || !(AUDIT_ACTIONS as readonly string[]).includes(filter.action))) {
      throw new BadRequestException('Invalid action filter');
    }
    const { store } = this.ready();
    return {
      items: await store.listAuditEvents(
        scope.units.map((unit) => unit.unit_id),
        scope.allUnits,
        { correlationId: filter.correlationId as string | undefined, action: filter.action as string | undefined },
      ),
    };
  }
}

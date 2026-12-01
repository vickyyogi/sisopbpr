import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

export interface LoginTransaction {
  nonce: string;
  verifier: string;
}

export type AuditAction =
  | 'auth.login_succeeded'
  | 'auth.logout'
  | 'auth.session_rejected'
  | 'foundation.records.read'
  | 'foundation.records.denied';

export interface AuditEventInput {
  correlationId: string;
  action: AuditAction;
  entityType: 'SESSION' | 'RECORD';
  outcome: 'SUCCESS' | 'DENIED';
  actorIssuer?: string;
  actorSubject?: string;
  entityId?: string;
  organizationUnitId?: string;
}

export interface AuditQuery {
  correlationId?: string;
  action?: string;
}

export class AuthStore {
  constructor(private readonly database: Pool) {}

  async addLogin(handleHash: string, stateHash: string, transaction: LoginTransaction, expiresAt: Date) {
    await this.database.query(
      `INSERT INTO iam_auth.oidc_login_transactions (handle_hash, state_hash, nonce, verifier, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [handleHash, stateHash, transaction.nonce, transaction.verifier, expiresAt],
    );
  }

  async consumeLogin(handleHash: string, stateHash: string) {
    const { rows } = await this.database.query<LoginTransaction>(
      `DELETE FROM iam_auth.oidc_login_transactions
       WHERE handle_hash = $1 AND state_hash = $2 AND expires_at > now()
       RETURNING nonce, verifier`,
      [handleHash, stateHash],
    );
    return rows[0];
  }

  async replaceSession(previous: string | null, handle: string, issuer: string, subject: string, csrf: string, expires: Date) {
    await this.database.query(
      `WITH previous AS (DELETE FROM iam_auth.sessions WHERE handle_hash = $1)
       INSERT INTO iam_auth.sessions (handle_hash, issuer, subject, csrf_token, expires_at)
       VALUES ($2, $3, $4, $5, $6)`,
      [previous, handle, issuer, subject, csrf, expires],
    );
  }

  async getSession(handleHash: string) {
    const { rows } = await this.database.query<{ csrf_token: string; issuer: string; subject: string }>(
      'SELECT csrf_token, issuer, subject FROM iam_auth.sessions WHERE handle_hash = $1 AND expires_at > now()',
      [handleHash],
    );
    return rows[0];
  }

  async getActiveAssignments(issuer: string, subject: string) {
    const { rows } = await this.database.query<{
      role_code: string;
      scope_mode: string;
      unit_id: string;
      unit_code: string;
      unit_type: string;
    }>(
      `SELECT ua.role_code, ua.scope_mode, ou.id AS unit_id, ou.code AS unit_code, ou.unit_type
       FROM iam_auth.users u
       JOIN iam_auth.user_assignments ua ON ua.user_id = u.id AND ua.active = true
       JOIN iam_auth.organization_units ou ON ou.id = ua.organization_unit_id AND ou.active = true
       WHERE u.issuer = $1 AND u.subject = $2 AND u.active = true
       ORDER BY ou.code ASC`,
      [issuer, subject],
    );
    return rows;
  }

  async getActiveUnits() {
    const { rows } = await this.database.query<{ unit_id: string; unit_code: string }>(
      'SELECT id AS unit_id, code AS unit_code FROM iam_auth.organization_units WHERE active = true ORDER BY code ASC',
    );
    return rows;
  }

  async getUnitByCode(code: string) {
    const { rows } = await this.database.query<{ unit_id: string }>(
      'SELECT id AS unit_id FROM iam_auth.organization_units WHERE code = $1',
      [code],
    );
    return rows[0];
  }

  async listRecords(unitIds: string[]) {
    const { rows } = await this.database.query<{
      id: string;
      referenceCode: string;
      title: string;
      unitCode: string;
    }>(
      `SELECT r.id, r.reference_code AS "referenceCode", r.title, ou.code AS "unitCode"
       FROM iam_auth.synthetic_branch_records r
       JOIN iam_auth.organization_units ou ON ou.id = r.organization_unit_id
       WHERE r.organization_unit_id = ANY($1::text[])
       ORDER BY r.id ASC`,
      [unitIds],
    );
    return rows;
  }

  async getRecord(id: string) {
    const { rows } = await this.database.query<{
      id: string;
      unitId: string;
      referenceCode: string;
      title: string;
      unitCode: string;
    }>(
      `SELECT r.id, r.organization_unit_id AS "unitId", r.reference_code AS "referenceCode", r.title, ou.code AS "unitCode"
       FROM iam_auth.synthetic_branch_records r
       JOIN iam_auth.organization_units ou ON ou.id = r.organization_unit_id
       WHERE r.id = $1`,
      [id],
    );
    return rows[0];
  }

  async deleteSession(handleHash: string, csrf: string) {
    const { rows } = await this.database.query<{ issuer: string; subject: string }>(
      `DELETE FROM iam_auth.sessions WHERE handle_hash = $1 AND csrf_token = $2 AND expires_at > now()
       RETURNING issuer, subject`,
      [handleHash, csrf],
    );
    return rows[0];
  }

  async addAuditEvent(event: AuditEventInput) {
    await this.database.query(
      `INSERT INTO audit.events (id, correlation_id, actor_issuer, actor_subject, action, entity_type, entity_id,
         organization_unit_id, outcome)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        randomUUID(), event.correlationId, event.actorIssuer ?? null, event.actorSubject ?? null, event.action,
        event.entityType, event.entityId ?? null, event.organizationUnitId ?? null, event.outcome,
      ],
    );
  }

  async listAuditEvents(unitIds: string[], includeSystemEvents: boolean, filter: AuditQuery) {
    const { rows } = await this.database.query<{
      correlationId: string;
      actorSubject: string | null;
      action: string;
      entityType: string;
      entityId: string | null;
      organizationUnitId: string | null;
      outcome: string;
      createdAt: Date;
    }>(
      `SELECT correlation_id AS "correlationId", actor_subject AS "actorSubject", action, entity_type AS "entityType",
         entity_id AS "entityId", organization_unit_id AS "organizationUnitId", outcome, created_at AS "createdAt"
       FROM audit.events
       WHERE (organization_unit_id = ANY($1::text[]) OR ($2 AND organization_unit_id IS NULL))
         AND ($3::text IS NULL OR correlation_id = $3)
         AND ($4::text IS NULL OR action = $4)
       ORDER BY created_at DESC, id DESC
       LIMIT 200`,
      [unitIds, includeSystemEvents, filter.correlationId ?? null, filter.action ?? null],
    );
    return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
  }

  async pruneExpired() {
    await this.database.query(
      `WITH expired_transactions AS (
         DELETE FROM iam_auth.oidc_login_transactions WHERE handle_hash IN (
           SELECT handle_hash FROM iam_auth.oidc_login_transactions
           WHERE expires_at <= now() ORDER BY expires_at LIMIT 100
         )
       )
       DELETE FROM iam_auth.sessions WHERE handle_hash IN (
         SELECT handle_hash FROM iam_auth.sessions WHERE expires_at <= now() ORDER BY expires_at LIMIT 100
       )`,
    );
  }
}

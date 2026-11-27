import type { Pool } from 'pg';

export interface LoginTransaction {
  nonce: string;
  verifier: string;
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
    const { rows } = await this.database.query<{ csrf_token: string }>(
      'SELECT csrf_token FROM iam_auth.sessions WHERE handle_hash = $1 AND expires_at > now()',
      [handleHash],
    );
    return rows[0];
  }

  async deleteSession(handleHash: string, csrf: string) {
    const { rowCount } = await this.database.query(
      'DELETE FROM iam_auth.sessions WHERE handle_hash = $1 AND csrf_token = $2 AND expires_at > now()',
      [handleHash, csrf],
    );
    return rowCount === 1;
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

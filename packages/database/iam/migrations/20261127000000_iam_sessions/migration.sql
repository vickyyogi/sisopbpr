BEGIN;

CREATE TABLE iam_auth.oidc_login_transactions (
    handle_hash char(64) PRIMARY KEY,
    state_hash char(64) NOT NULL,
    nonce text NOT NULL,
    verifier text NOT NULL,
    expires_at timestamptz(3) NOT NULL
);

CREATE TABLE iam_auth.sessions (
    handle_hash char(64) PRIMARY KEY,
    issuer text NOT NULL,
    subject text NOT NULL,
    csrf_token char(43) NOT NULL,
    created_at timestamptz(3) NOT NULL DEFAULT now(),
    expires_at timestamptz(3) NOT NULL
);

CREATE INDEX oidc_login_transactions_expires_idx ON iam_auth.oidc_login_transactions (expires_at);
CREATE INDEX sessions_expires_idx ON iam_auth.sessions (expires_at);

GRANT SELECT, INSERT, DELETE ON iam_auth.oidc_login_transactions, iam_auth.sessions TO bpr_iam_runtime;

COMMIT;

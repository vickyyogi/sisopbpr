BEGIN;

CREATE TABLE iam_auth.organization_units (
    id text PRIMARY KEY,
    code text NOT NULL UNIQUE,
    name text NOT NULL,
    unit_type text NOT NULL CHECK (unit_type IN ('HEAD_OFFICE', 'BRANCH')),
    active boolean NOT NULL DEFAULT true
);

CREATE TABLE iam_auth.users (
    id text PRIMARY KEY,
    issuer text NOT NULL,
    subject text NOT NULL,
    username text NOT NULL,
    active boolean NOT NULL DEFAULT true,
    CONSTRAINT users_issuer_subject_key UNIQUE (issuer, subject)
);

CREATE TABLE iam_auth.user_assignments (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES iam_auth.users (id) ON DELETE RESTRICT,
    organization_unit_id text NOT NULL REFERENCES iam_auth.organization_units (id) ON DELETE RESTRICT,
    role_code text NOT NULL,
    scope_mode text NOT NULL CHECK (scope_mode IN ('ASSIGNED_UNIT', 'ALL_UNITS')),
    active boolean NOT NULL DEFAULT true
);

CREATE TABLE iam_auth.synthetic_branch_records (
    id text PRIMARY KEY,
    organization_unit_id text NOT NULL REFERENCES iam_auth.organization_units (id) ON DELETE RESTRICT,
    reference_code text NOT NULL UNIQUE,
    title text NOT NULL,
    created_at timestamptz(3) NOT NULL DEFAULT now()
);

CREATE INDEX user_assignments_user_active_idx ON iam_auth.user_assignments (user_id, active);
CREATE INDEX synthetic_branch_records_unit_id_idx ON iam_auth.synthetic_branch_records (organization_unit_id, id);

GRANT SELECT ON iam_auth.organization_units, iam_auth.users, iam_auth.user_assignments, iam_auth.synthetic_branch_records TO bpr_iam_runtime;

COMMIT;

BEGIN;

CREATE TABLE audit.events (
    id text PRIMARY KEY,
    correlation_id text NOT NULL,
    actor_issuer text,
    actor_subject text,
    action text NOT NULL CHECK (action IN (
        'auth.login_succeeded',
        'auth.logout',
        'auth.session_rejected',
        'foundation.records.read',
        'foundation.records.denied'
    )),
    entity_type text NOT NULL,
    entity_id text,
    organization_unit_id text,
    outcome text NOT NULL CHECK (outcome IN ('SUCCESS', 'DENIED')),
    created_at timestamptz(3) NOT NULL DEFAULT now()
);

CREATE INDEX audit_events_created_at_idx ON audit.events (created_at);
CREATE INDEX audit_events_correlation_id_idx ON audit.events (correlation_id);
CREATE INDEX audit_events_unit_created_at_idx ON audit.events (organization_unit_id, created_at);

-- Append-only: runtime may write and read events, never modify or erase them.
GRANT SELECT, INSERT ON audit.events TO bpr_iam_runtime;

COMMIT;

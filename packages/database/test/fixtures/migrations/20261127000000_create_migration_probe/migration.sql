BEGIN;

CREATE TABLE foundation_fixture.migration_probe (
    id integer PRIMARY KEY,
    label text NOT NULL
);

GRANT SELECT, INSERT ON foundation_fixture.migration_probe TO bpr_runtime;

COMMIT;

\getenv migrator_password BPR_IMS_MIGRATOR_PASSWORD
\getenv runtime_password BPR_IMS_RUNTIME_PASSWORD

BEGIN;

CREATE ROLE bpr_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'migrator_password';
CREATE ROLE bpr_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'runtime_password';

REVOKE ALL ON DATABASE bpr_ims_test FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE bpr_ims_test TO bpr_migrator, bpr_runtime;

CREATE SCHEMA foundation_fixture AUTHORIZATION bpr_migrator;
GRANT USAGE ON SCHEMA foundation_fixture TO bpr_runtime;

COMMIT;

BEGIN;
CREATE ROLE bpr_iam_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'migrator_password';
CREATE ROLE bpr_iam_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'runtime_password';
REVOKE ALL ON DATABASE bpr_ims_iam_test FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE bpr_ims_iam_test TO bpr_iam_migrator, bpr_iam_runtime;
CREATE SCHEMA iam_auth AUTHORIZATION bpr_iam_migrator;
GRANT USAGE ON SCHEMA iam_auth TO bpr_iam_runtime;
COMMIT;

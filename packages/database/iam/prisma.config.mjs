import { defineConfig } from 'prisma/config';

let url;
try {
  const candidate = new URL(process.env.IAM_MIGRATOR_DATABASE_URL ?? '');
  if (candidate.protocol !== 'postgresql:' || candidate.hostname !== '127.0.0.1' ||
    candidate.username !== 'bpr_iam_migrator' || !candidate.password ||
    !['/bpr_ims_iam', '/bpr_ims_iam_test'].includes(candidate.pathname)) throw new Error();
  candidate.search = '?schema=iam_auth';
  url = candidate.href;
} catch {
  throw new Error('IAM migration requires a local IAM database and the migrator role.');
}

export default defineConfig({
  schema: 'schema.prisma',
  migrations: { path: 'migrations' },
  datasource: { url },
});

import { readFileSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

const password = readFileSync('/run/secrets/migrator_password', 'utf8');
if (!/^[a-f0-9]{64}$/.test(password)) {
  throw new Error('Expected the generated migration test credential.');
}

export default defineConfig({
  schema: 'schema.prisma',
  migrations: { path: 'migrations' },
  datasource: {
    url: 'postgresql://bpr_migrator:' + password + '@postgres:5432/bpr_ims_test?schema=foundation_fixture',
  },
});

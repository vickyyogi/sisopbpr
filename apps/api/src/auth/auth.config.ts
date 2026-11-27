export interface AuthConfig {
  origin: URL;
  issuer: URL;
  clientId: string;
  clientSecret: string;
  databaseUrl: string;
  transactionSeconds: number;
  sessionSeconds: number;
  assurance: string;
  local: boolean;
}

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

export function loadAuthConfig(env: NodeJS.ProcessEnv): AuthConfig | null {
  if (!env.IAM_MODE && !Object.keys(env).some((key) => key.startsWith('IAM_'))) {
    return null;
  }

  try {
    const local = env.IAM_MODE === 'local';
    if ((!local && env.IAM_MODE !== 'staging') || (local && env.NODE_ENV === 'production')) {
      throw new Error();
    }

    function required(key: string) {
      const value = env[key];
      if (!value?.trim()) throw new Error();
      return value;
    }

    function seconds(key: string) {
      const value = Number(required(key));
      if (!Number.isSafeInteger(value) || value <= 0 || value > 2_147_483) throw new Error();
      return value;
    }

    const origin = new URL(required('IAM_APP_ORIGIN'));
    const issuer = new URL(required('IAM_ISSUER'));
    for (const url of [origin, issuer]) {
      if (url.username || url.password || url.search || url.hash) throw new Error();
      if (local ? url.hostname !== '127.0.0.1' || url.protocol !== 'http:' : url.protocol !== 'https:') {
        throw new Error();
      }
    }
    if (origin.pathname !== '/' || issuer.pathname.endsWith('/') || (!local && origin.hostname === issuer.hostname)) {
      throw new Error();
    }

    const databaseUrl = required('IAM_DATABASE_URL');
    const database = new URL(databaseUrl);
    if (database.protocol !== 'postgresql:' || database.username !== 'bpr_iam_runtime' || !database.password) {
      throw new Error();
    }
    if (database.hash) throw new Error();
    if (local) {
      if (database.hostname !== '127.0.0.1' || database.search ||
        !['/bpr_ims_iam', '/bpr_ims_iam_test'].includes(database.pathname)) throw new Error();
    } else {
      const options = [...database.searchParams.keys()];
      if (database.searchParams.get('sslmode') !== 'verify-full' ||
        options.some((key) => !['sslmode', 'sslrootcert'].includes(key)) ||
        options.length !== new Set(options).size) throw new Error();
    }
    return {
      origin, issuer, databaseUrl, local,
      clientId: required('IAM_CLIENT_ID'),
      clientSecret: required('IAM_CLIENT_SECRET'),
      transactionSeconds: seconds('IAM_TRANSACTION_SECONDS'),
      sessionSeconds: seconds('IAM_SESSION_SECONDS'),
      assurance: required('IAM_REQUIRED_ACR'),
    };
  } catch {
    throw new Error('Invalid IAM configuration. Check the required settings and environment mode.');
  }
}

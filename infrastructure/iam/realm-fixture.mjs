export const realmName = 'bpr-ims-iam-test';
export const clientId = 'bpr-ims-iam-test';
export const username = 'synthetic-user';
export const assurance = 'fixture-mfa';

export function buildRealm(origin, clientSecret, password, otpSecret) {
  return {
    realm: realmName,
    enabled: true,
    sslRequired: 'none',
    registrationAllowed: false,
    browserFlow: 'fixture-browser',
    attributes: { 'acr.loa.map': JSON.stringify({ [assurance]: 2 }) },
    otpPolicyType: 'totp',
    otpPolicyAlgorithm: 'HmacSHA1',
    otpPolicyDigits: 6,
    otpPolicyPeriod: 30,
    authenticatorConfig: [{ alias: 'fixture-level-two', config: { 'loa-condition-level': '2', 'loa-max-age': '0' } }],
    authenticationFlows: [
      {
        alias: 'fixture-browser', providerId: 'basic-flow', topLevel: true, builtIn: false,
        authenticationExecutions: [
          { authenticator: 'auth-username-password-form', requirement: 'REQUIRED', priority: 10 },
          { flowAlias: 'fixture-mfa-flow', authenticatorFlow: true, requirement: 'CONDITIONAL', priority: 20 },
        ],
      },
      {
        alias: 'fixture-mfa-flow', providerId: 'basic-flow', topLevel: false, builtIn: false,
        authenticationExecutions: [
          { authenticator: 'conditional-level-of-authentication', authenticatorConfig: 'fixture-level-two',
            requirement: 'REQUIRED', priority: 10 },
          { authenticator: 'auth-otp-form', requirement: 'REQUIRED', priority: 20 },
        ],
      },
    ],
    clients: [{
      clientId,
      enabled: true,
      protocol: 'openid-connect',
      secret: clientSecret,
      publicClient: false,
      standardFlowEnabled: true,
      directAccessGrantsEnabled: false,
      implicitFlowEnabled: false,
      serviceAccountsEnabled: false,
      redirectUris: [origin + '/api/v1/auth/callback'],
      attributes: {
        'pkce.code.challenge.method': 'S256',
        'post.logout.redirect.uris': origin + '/',
        'id.token.signed.response.alg': 'RS256',
      },
      defaultClientScopes: ['acr'],
    }],
    users: [{
      username,
      firstName: 'Synthetic',
      lastName: 'User',
      email: 'synthetic-user@example.invalid',
      emailVerified: true,
      enabled: true,
      credentials: [
        { type: 'password', value: password },
        { type: 'otp',
          secretData: JSON.stringify({ value: otpSecret }),
          credentialData: JSON.stringify({ subType: 'totp', digits: 6, counter: 0, period: 30, algorithm: 'HmacSHA1' }) },
      ],
    }],
  };
}

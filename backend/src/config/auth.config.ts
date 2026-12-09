export function authConfig() {
  return {
    ssoIssuer: process.env.SSO_ISSUER ?? 'http://localhost:3001',
    frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    sessionCookie: 'iam_sid',
    sessionTtlSec: 60 * 60 * 24,
    ssoInternalSecret: process.env.SSO_INTERNAL_SECRET?.trim() || null,
  };
}

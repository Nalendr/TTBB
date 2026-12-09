export function appConfig() {
  return {
    port: Number(process.env.PORT ?? 3001),
    nodeEnv: process.env.NODE_ENV ?? 'development',
    frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    trustProxy: process.env.TRUST_PROXY === 'true',
    qiraBaseUrl: process.env.QIRA_BASE_URL ?? 'http://localhost:3002',
    qiraRedirectUri: process.env.QIRA_REDIRECT_URI ?? null,
    omiraBaseUrl: process.env.OMIRA_BASE_URL ?? 'http://localhost:3003',
    omiraRedirectUri: process.env.OMIRA_REDIRECT_URI ?? null,
  };
}

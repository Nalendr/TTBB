export function securityConfig() {
  return {
    cookieSecure:
      process.env.COOKIE_SECURE === 'true' ||
      process.env.NODE_ENV === 'production',
    loginRateLimitWindowSec: 60 * 15,
    loginRateLimitMaxAttempts: 5,
    hrWebhookSecret: process.env.HR_WEBHOOK_SECRET?.trim() || null,
  };
}

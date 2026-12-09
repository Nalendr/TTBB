export function databaseConfig() {
  const rawInterval = Number(process.env.HR_SYNC_INTERVAL_MS);
  return {
    pgUrl:
      process.env.DATABASE_URL ??
      'postgresql://postgres:postgres@localhost:5432/nal',
    redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
    hrMysql: {
      url: process.env.HR_MYSQL_URL?.trim() || null,
      host: process.env.HR_MYSQL_HOST?.trim() || null,
      port: Number(process.env.HR_MYSQL_PORT ?? 3306),
      user: process.env.HR_MYSQL_USER?.trim() || '',
      password: process.env.HR_MYSQL_PASSWORD ?? '',
      database: process.env.HR_MYSQL_DATABASE?.trim() || 'hr',
      syncIntervalMs:
        Number.isFinite(rawInterval) && rawInterval >= 60_000
          ? rawInterval
          : 15 * 60 * 1000,
    },
  };
}

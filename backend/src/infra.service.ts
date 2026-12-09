import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { generateRsaSigningKey, hashPassword } from './auth/crypto.util';
import { runMigrations } from './db/migrate';
import { ensureDepartment } from './db/org-schema';
import { seedOmiraDirectory } from './db/omira-seed';
import { seedQiraDirectory } from './db/qira-seed';

@Injectable()
export class InfraService implements OnModuleInit, OnModuleDestroy {
  readonly pg = new Pool({
    connectionString:
      process.env.DATABASE_URL ??
      'postgresql://postgres:postgres@localhost:5432/nal',
  });

  readonly redis = new Redis(
    process.env.REDIS_URL ?? 'redis://localhost:6379',
    {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
    },
  );

  async onModuleInit(): Promise<void> {
    await this.initSchemaAndSeed();
  }

  private async initSchemaAndSeed(): Promise<void> {
    await runMigrations(this.pg);

    const keyCount = await this.pg.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM signing_keys',
    );
    if (keyCount.rows[0]?.count === '0') {
      const key = generateRsaSigningKey('nal-key-1');
      await this.pg.query(
        'INSERT INTO signing_keys (kid, public_jwk, private_pem) VALUES ($1, $2, $3) ON CONFLICT (kid) DO NOTHING',
        [key.kid, JSON.stringify(key.publicJwk), key.privatePem],
      );
    }

    const userCount = await this.pg.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM users',
    );
    if (userCount.rows[0]?.count === '0') {
      await this.seedDefaults();
    }
    await seedQiraDirectory(this.pg);
    await seedOmiraDirectory(this.pg);
  }

  private async seedDefaults(): Promise<void> {
    const client = await this.pg.connect();
    try {
      await client.query('BEGIN');

      const adminRole = await client.query<{ id: string }>(
        `INSERT INTO roles (name, description) VALUES ('admin', 'Full IAM & module administrator') RETURNING id`,
      );
      const employeeRole = await client.query<{ id: string }>(
        `INSERT INTO roles (name, description) VALUES ('employee', 'Standard employee role') RETURNING id`,
      );
      await client.query(
        `INSERT INTO roles (name, description) VALUES ('viewer', 'Read-only viewer role')`,
      );

      const itDeptId = await ensureDepartment(client, 'IT Security');
      const engDeptId = await ensureDepartment(client, 'Engineering');

      const adminUser = await client.query<{ id: string }>(
        `INSERT INTO users (email, name, department_id, password_hash) VALUES ($1, $2, $3, $4) RETURNING id`,
        ['admin@nal.local', 'Portal Admin', itDeptId, hashPassword('Admin123!')],
      );
      const aliceUser = await client.query<{ id: string }>(
        `INSERT INTO users (email, name, department_id, password_hash) VALUES ($1, $2, $3, $4) RETURNING id`,
        ['alice@nal.local', 'Alice Employee', engDeptId, hashPassword('User123!')],
      );

      await client.query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2), ($3, $4)`,
        [
          adminUser.rows[0].id,
          adminRole.rows[0].id,
          aliceUser.rows[0].id,
          employeeRole.rows[0].id,
        ],
      );

      const analyticsMod = await client.query<{ id: string }>(
        `INSERT INTO modules (slug, name, description, base_url, redirect_uris)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [
          'demo-analytics',
          'Analytics App',
          'Demo reporting & analytics module',
          'http://localhost:3000/demo/analytics',
          ['http://localhost:3000/demo/analytics/callback'],
        ],
      );
      const billingMod = await client.query<{ id: string }>(
        `INSERT INTO modules (slug, name, description, base_url, redirect_uris)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [
          'demo-billing',
          'Billing Portal',
          'Restricted finance & billing website',
          'http://localhost:3000/demo/billing',
          ['http://localhost:3000/demo/billing/callback'],
        ],
      );

      await client.query(
        `INSERT INTO role_module_permissions (role_id, module_id, access_level)
         VALUES ($1, $2, 'admin'), ($1, $3, 'admin'), ($4, $2, 'read')`,
        [
          adminRole.rows[0].id,
          analyticsMod.rows[0].id,
          billingMod.rows[0].id,
          employeeRole.rows[0].id,
        ],
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async recordAudit(
    userId: string | null,
    event: string,
    moduleSlug: string | null = null,
    detail: Record<string, unknown> = {},
  ): Promise<void> {
    await this.pg.query(
      `INSERT INTO audit_logs (user_id, event, module_slug, detail) VALUES ($1, $2, $3, $4)`,
      [userId, event, moduleSlug, JSON.stringify(detail)],
    );
  }

  async checkPostgres(): Promise<'up' | 'down'> {
    try {
      await this.pg.query('SELECT 1');
      return 'up';
    } catch {
      return 'down';
    }
  }

  async checkRedis(): Promise<'up' | 'down'> {
    try {
      const res = await this.redis.ping();
      return res === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([this.pg.end(), this.redis.quit()]);
  }
}

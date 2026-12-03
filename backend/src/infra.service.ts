import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { generateRsaSigningKey, hashPassword } from './auth/crypto.util';
import { seedDepartmentsAndEmployees } from './db/directory-seed';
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
    await this.pg.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        department TEXT NOT NULL DEFAULT 'General',
        password_hash TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      ALTER TABLE users ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT 'General';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS npk TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS plant_code TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_npk ON users (npk) WHERE npk IS NOT NULL;

      CREATE TABLE IF NOT EXISTS roles (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT UNIQUE NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS user_roles (
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        PRIMARY KEY (user_id, role_id)
      );

      CREATE TABLE IF NOT EXISTS modules (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        slug TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        base_url TEXT NOT NULL,
        redirect_uris TEXT[] NOT NULL DEFAULT '{}',
        client_secret_hash TEXT,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS role_module_permissions (
        role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        module_id UUID NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
        access_level TEXT NOT NULL DEFAULT 'read' CHECK (access_level IN ('read', 'write', 'admin')),
        PRIMARY KEY (role_id, module_id)
      );

      CREATE TABLE IF NOT EXISTS user_module_rules (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        module_id UUID NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
        effect TEXT NOT NULL CHECK (effect IN ('ALLOW', 'DENY')),
        access_level TEXT NOT NULL DEFAULT 'read' CHECK (access_level IN ('read', 'write', 'admin')),
        reason TEXT NOT NULL DEFAULT '',
        expires_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (user_id, module_id)
      );

      CREATE TABLE IF NOT EXISTS signing_keys (
        kid TEXT PRIMARY KEY,
        public_jwk JSONB NOT NULL,
        private_pem TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        event TEXT NOT NULL,
        module_slug TEXT,
        detail JSONB NOT NULL DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS access_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        module_id UUID NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
        requested_level TEXT NOT NULL DEFAULT 'read' CHECK (requested_level IN ('read', 'write', 'admin')),
        reason TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
        reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
        review_note TEXT NOT NULL DEFAULT '',
        expires_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        reviewed_at TIMESTAMPTZ
      );
    `);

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
    await seedDepartmentsAndEmployees(this.pg);
    await seedQiraDirectory(this.pg);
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

      const adminUser = await client.query<{ id: string }>(
        `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id`,
        ['admin@nal.local', 'Portal Admin', hashPassword('Admin123!')],
      );
      const aliceUser = await client.query<{ id: string }>(
        `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id`,
        ['alice@nal.local', 'Alice Employee', hashPassword('User123!')],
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

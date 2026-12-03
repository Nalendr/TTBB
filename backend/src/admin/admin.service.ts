import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hashPassword } from '../auth/crypto.util';
import { AccessLevel, PolicyService } from '../iam/policy.service';
import { InfraService } from '../infra.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly infra: InfraService,
    private readonly policy: PolicyService,
  ) {}

  async listUsers() {
    const res = await this.infra.pg.query(
      `SELECT u.id, u.email, u.name, u.department, u.is_active, u.created_at,
              COALESCE(
                json_agg(json_build_object('id', r.id, 'name', r.name))
                FILTER (WHERE r.id IS NOT NULL),
                '[]'
              ) AS roles
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       GROUP BY u.id
       ORDER BY u.department ASC, u.name ASC`,
    );
    return res.rows;
  }

  async createUser(
    actorId: string,
    dto: {
      email?: string;
      name?: string;
      department?: string;
      password?: string;
      roleIds?: string[];
    },
  ) {
    if (!dto.email || !dto.name || !dto.password) {
      throw new BadRequestException('email, name, and password are required');
    }
    const email = dto.email.trim().toLowerCase();
    const department = dto.department?.trim() || 'General';
    const client = await this.infra.pg.connect();
    try {
      await client.query('BEGIN');
      const created = await client.query<{ id: string }>(
        `INSERT INTO users (email, name, department, password_hash)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [email, dto.name.trim(), department, hashPassword(dto.password)],
      );
      const userId = created.rows[0].id;
      for (const roleId of dto.roleIds ?? []) {
        await client.query(
          `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [userId, roleId],
        );
      }
      await client.query('COMMIT');
      await this.infra.recordAudit(actorId, 'USER_CREATED', null, { email });
      return { id: userId, email };
    } catch (err: unknown) {
      await client.query('ROLLBACK');
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException('Email already exists');
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async setUserStatus(actorId: string, userId: string, isActive: boolean) {
    const res = await this.infra.pg.query(
      `UPDATE users SET is_active = $2 WHERE id = $1 RETURNING id, is_active`,
      [userId, isActive],
    );
    if (res.rowCount === 0) throw new NotFoundException('User not found');
    await this.infra.recordAudit(actorId, 'USER_STATUS_UPDATED', null, {
      targetUserId: userId,
      isActive,
    });
    return res.rows[0];
  }

  async setUserRoles(actorId: string, userId: string, roleIds: string[]) {
    const client = await this.infra.pg.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM user_roles WHERE user_id = $1', [userId]);
      for (const roleId of roleIds) {
        await client.query(
          `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [userId, roleId],
        );
      }
      await client.query('COMMIT');
      await this.infra.recordAudit(actorId, 'USER_ROLES_UPDATED', null, {
        targetUserId: userId,
        roleIds,
      });
      return { ok: true };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async listRoles() {
    const res = await this.infra.pg.query(
      `SELECT r.id, r.name, r.description,
              COALESCE(
                json_agg(
                  json_build_object('module_id', m.id, 'slug', m.slug, 'access_level', rmp.access_level)
                ) FILTER (WHERE m.id IS NOT NULL),
                '[]'
              ) AS permissions
       FROM roles r
       LEFT JOIN role_module_permissions rmp ON rmp.role_id = r.id
       LEFT JOIN modules m ON m.id = rmp.module_id
       GROUP BY r.id
       ORDER BY r.name ASC`,
    );
    return res.rows;
  }

  async createRole(actorId: string, dto: { name?: string; description?: string }) {
    if (!dto.name?.trim()) {
      throw new BadRequestException('Role name is required');
    }
    try {
      const res = await this.infra.pg.query(
        `INSERT INTO roles (name, description) VALUES ($1, $2) RETURNING id, name, description`,
        [dto.name.trim().toLowerCase(), dto.description?.trim() ?? ''],
      );
      await this.infra.recordAudit(actorId, 'ROLE_CREATED', null, {
        name: dto.name,
      });
      return res.rows[0];
    } catch (err: unknown) {
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException('Role already exists');
      }
      throw err;
    }
  }

  async setRoleModules(
    actorId: string,
    roleId: string,
    permissions: Array<{ moduleId: string; accessLevel: AccessLevel }>,
  ) {
    const client = await this.infra.pg.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'DELETE FROM role_module_permissions WHERE role_id = $1',
        [roleId],
      );
      for (const perm of permissions) {
        await client.query(
          `INSERT INTO role_module_permissions (role_id, module_id, access_level)
           VALUES ($1, $2, $3)`,
          [roleId, perm.moduleId, perm.accessLevel],
        );
      }
      await client.query('COMMIT');
      await this.infra.recordAudit(actorId, 'ROLE_PERMISSIONS_UPDATED', null, {
        roleId,
        permissions,
      });
      return { ok: true };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async listModules() {
    const res = await this.infra.pg.query(
      `SELECT id, slug, name, description, base_url, redirect_uris, is_active, created_at
       FROM modules ORDER BY created_at ASC`,
    );
    return res.rows;
  }

  async createModule(
    actorId: string,
    dto: {
      slug?: string;
      name?: string;
      description?: string;
      baseUrl?: string;
      redirectUris?: string[];
    },
  ) {
    if (!dto.slug?.trim() || !dto.name?.trim() || !dto.baseUrl?.trim()) {
      throw new BadRequestException('slug, name, and baseUrl are required');
    }
    const slug = dto.slug.trim().toLowerCase();
    try {
      const res = await this.infra.pg.query(
        `INSERT INTO modules (slug, name, description, base_url, redirect_uris)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, slug, name, description, base_url, redirect_uris, is_active`,
        [
          slug,
          dto.name.trim(),
          dto.description?.trim() ?? '',
          dto.baseUrl.trim(),
          dto.redirectUris ?? [],
        ],
      );
      await this.infra.recordAudit(actorId, 'MODULE_CREATED', slug);
      return res.rows[0];
    } catch (err: unknown) {
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException('Module slug already exists');
      }
      throw err;
    }
  }

  async updateModule(
    actorId: string,
    id: string,
    dto: {
      name?: string;
      description?: string;
      baseUrl?: string;
      redirectUris?: string[];
      isActive?: boolean;
    },
  ) {
    const res = await this.infra.pg.query(
      `UPDATE modules
       SET name = COALESCE($2, name),
           description = COALESCE($3, description),
           base_url = COALESCE($4, base_url),
           redirect_uris = COALESCE($5, redirect_uris),
           is_active = COALESCE($6, is_active)
       WHERE id = $1
       RETURNING id, slug, name, description, base_url, redirect_uris, is_active`,
      [
        id,
        dto.name ?? null,
        dto.description ?? null,
        dto.baseUrl ?? null,
        dto.redirectUris ?? null,
        dto.isActive ?? null,
      ],
    );
    if (res.rowCount === 0) throw new NotFoundException('Module not found');
    await this.infra.recordAudit(
      actorId,
      'MODULE_UPDATED',
      (res.rows[0] as { slug: string }).slug,
    );
    return res.rows[0];
  }

  async listRules() {
    const res = await this.infra.pg.query(
      `SELECT r.id, r.user_id, u.email AS user_email, u.name AS user_name,
              r.module_id, m.slug AS module_slug, m.name AS module_name,
              r.effect, r.access_level, r.reason, r.expires_at, r.created_at
       FROM user_module_rules r
       JOIN users u ON u.id = r.user_id
       JOIN modules m ON m.id = r.module_id
       ORDER BY r.created_at DESC`,
    );
    return res.rows;
  }

  async upsertRule(
    actorId: string,
    dto: {
      userId?: string;
      moduleId?: string;
      effect?: 'ALLOW' | 'DENY';
      accessLevel?: AccessLevel;
      reason?: string;
      expiresAt?: string | null;
    },
  ) {
    if (!dto.userId || !dto.moduleId || !dto.effect) {
      throw new BadRequestException('userId, moduleId, and effect are required');
    }
    const res = await this.infra.pg.query(
      `INSERT INTO user_module_rules (user_id, module_id, effect, access_level, reason, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, module_id)
       DO UPDATE SET effect = EXCLUDED.effect,
                     access_level = EXCLUDED.access_level,
                     reason = EXCLUDED.reason,
                     expires_at = EXCLUDED.expires_at
       RETURNING *`,
      [
        dto.userId,
        dto.moduleId,
        dto.effect,
        dto.accessLevel ?? 'read',
        dto.reason?.trim() ?? '',
        dto.expiresAt || null,
      ],
    );
    await this.infra.recordAudit(actorId, 'RULE_UPSERTED', null, {
      userId: dto.userId,
      moduleId: dto.moduleId,
      effect: dto.effect,
      accessLevel: dto.accessLevel ?? 'read',
    });
    return res.rows[0];
  }

  async deleteRule(actorId: string, id: string) {
    const res = await this.infra.pg.query(
      `DELETE FROM user_module_rules WHERE id = $1 RETURNING user_id, module_id`,
      [id],
    );
    if (res.rowCount === 0) throw new NotFoundException('Rule not found');
    await this.infra.recordAudit(actorId, 'RULE_DELETED', null, res.rows[0]);
    return { ok: true };
  }

  async listAuditLogs() {
    const res = await this.infra.pg.query(
      `SELECT a.id, a.event, a.module_slug, a.detail, a.created_at,
              u.email AS user_email
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.user_id
       ORDER BY a.created_at DESC
       LIMIT 100`,
    );
    return res.rows;
  }

  evaluateAccess(userId: string, moduleId: string) {
    if (!userId || !moduleId) {
      throw new BadRequestException('userId and moduleId are required');
    }
    return this.policy.explainAccess(userId, moduleId);
  }
}

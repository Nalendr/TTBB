import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { hashPassword } from '../auth/crypto.util';
import {
  ensureDepartment,
  HR_UNITS_JSON_SUBQUERY,
  USER_ORG_JOINS_SQL,
} from '../db/org-schema';
import { AccessLevel, PolicyService } from '../iam/policy.service';
import { InfraService } from '../infra.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly infra: InfraService,
    private readonly policy: PolicyService,
    private readonly authService: AuthService,
  ) {}

  private normalizePlantCode(raw?: string | null): string | null {
    const val = raw?.trim().toUpperCase();
    if (!val) return null;
    if (val !== 'UNIT' && val !== 'BODY' && val !== 'ELECTRIC') {
      throw new BadRequestException(
        'plantCode must be UNIT, BODY, ELECTRIC, or empty',
      );
    }
    return val;
  }

  async listUsers() {
    const res = await this.infra.pg.query(
      `SELECT u.id, u.email, u.npk, u.plant_code, u.name,
              COALESCE(d.name, 'General') AS department,
              c.code AS company, u.position, dv.name AS division,
              s.name AS section, ss.name AS sub_section,
              ${HR_UNITS_JSON_SUBQUERY},
              u.must_change_password, u.is_synthetic_email,
              u.is_active, u.created_at,
              COALESCE(
                (
                  SELECT json_agg(json_build_object('id', r.id, 'name', r.name) ORDER BY r.name ASC)
                  FROM user_roles ur
                  JOIN roles r ON r.id = ur.role_id
                  WHERE ur.user_id = u.id
                ),
                '[]'::json
              ) AS roles
       FROM users u
       ${USER_ORG_JOINS_SQL}
       ORDER BY COALESCE(d.name, 'General') ASC, u.name ASC`,
    );
    return res.rows;
  }

  async createUser(
    actorId: string,
    dto: {
      email?: string;
      npk?: string;
      plantCode?: string | null;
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
    const npk = dto.npk?.trim().toUpperCase() || null;
    const plantCode = this.normalizePlantCode(dto.plantCode);
    const department = dto.department?.trim() || 'General';
    const client = await this.infra.pg.connect();
    try {
      await client.query('BEGIN');
      const departmentId = await ensureDepartment(client, department);
      const created = await client.query<{ id: string }>(
        `INSERT INTO users (email, npk, plant_code, name, department_id, password_hash)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [email, npk, plantCode, dto.name.trim(), departmentId, hashPassword(dto.password)],
      );
      const userId = created.rows[0].id;
      for (const roleId of dto.roleIds ?? []) {
        await client.query(
          `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [userId, roleId],
        );
      }
      await client.query('COMMIT');
      await this.infra.recordAudit(actorId, 'USER_CREATED', null, {
        email,
        npk,
        plantCode,
      });
      return { id: userId, email, npk, plantCode };
    } catch (err: unknown) {
      await client.query('ROLLBACK');
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException('Email or NPK already exists');
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async setUserPlant(
    actorId: string,
    userId: string,
    rawPlantCode?: string | null,
  ) {
    const plantCode = this.normalizePlantCode(rawPlantCode);
    const res = await this.infra.pg.query<{
      id: string;
      email: string;
      plant_code: string | null;
    }>(
      `UPDATE users SET plant_code = $2 WHERE id = $1 RETURNING id, email, plant_code`,
      [userId, plantCode],
    );
    if (res.rowCount === 0) throw new NotFoundException('User not found');
    const updated = res.rows[0];
    await this.infra.recordAudit(actorId, 'USER_PLANT_UPDATED', null, {
      targetUserId: userId,
      targetEmail: updated.email,
      plantCode: updated.plant_code,
    });
    return { id: updated.id, plant_code: updated.plant_code };
  }

  async setUserStatus(actorId: string, userId: string, isActive: boolean) {
    const res = await this.infra.pg.query<{
      id: string;
      email: string;
      is_active: boolean;
    }>(
      `UPDATE users SET is_active = $2 WHERE id = $1 RETURNING id, email, is_active`,
      [userId, isActive],
    );
    if (res.rowCount === 0) throw new NotFoundException('User not found');
    const updated = res.rows[0];
    if (!isActive) {
      await this.authService.revokeUserSessions(userId);
    }
    await this.infra.recordAudit(actorId, 'USER_STATUS_UPDATED', null, {
      targetUserId: userId,
      targetEmail: updated.email,
      isActive,
    });
    return { id: updated.id, is_active: updated.is_active };
  }

  async resetUserPassword(
    actorId: string,
    userId: string,
    newPassword: string,
  ) {
    if (!newPassword || newPassword.length < 8) {
      throw new BadRequestException(
        'New password must be at least 8 characters',
      );
    }
    const res = await this.infra.pg.query<{ id: string; email: string }>(
      `UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING id, email`,
      [userId, hashPassword(newPassword)],
    );
    if (res.rowCount === 0) throw new NotFoundException('User not found');
    const updated = res.rows[0];
    await this.authService.revokeUserSessions(userId);
    await this.infra.recordAudit(actorId, 'PASSWORD_RESET_BY_ADMIN', null, {
      targetUserId: userId,
      targetEmail: updated.email,
    });
    return { ok: true };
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
      const [userRes, rolesRes] = await Promise.all([
        client.query<{ email: string }>('SELECT email FROM users WHERE id = $1', [
          userId,
        ]),
        client.query<{ name: string }>(
          'SELECT name FROM roles WHERE id = ANY($1) ORDER BY name ASC',
          [roleIds],
        ),
      ]);
      await client.query('COMMIT');
      await this.infra.recordAudit(actorId, 'USER_ROLES_UPDATED', null, {
        targetUserId: userId,
        targetEmail: userRes.rows[0]?.email ?? null,
        roleIds,
        roleNames: rolesRes.rows.map((r) => r.name),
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
      const [roleRes, modRes] = await Promise.all([
        client.query<{ name: string }>('SELECT name FROM roles WHERE id = $1', [
          roleId,
        ]),
        client.query<{ id: string; slug: string }>(
          'SELECT id, slug FROM modules WHERE id = ANY($1)',
          [permissions.map((p) => p.moduleId)],
        ),
      ]);
      const slugMap = new Map(modRes.rows.map((m) => [m.id, m.slug]));
      await client.query('COMMIT');
      await this.infra.recordAudit(actorId, 'ROLE_PERMISSIONS_UPDATED', null, {
        roleId,
        roleName: roleRes.rows[0]?.name ?? null,
        permissions: permissions.map((p) => ({
          ...p,
          moduleSlug: slugMap.get(p.moduleId) ?? null,
        })),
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
    const updated = res.rows[0] as { slug: string; is_active: boolean };
    await this.infra.recordAudit(actorId, 'MODULE_UPDATED', updated.slug, {
      isActive: updated.is_active,
    });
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
    const [targetUserRes, targetModRes] = await Promise.all([
      this.infra.pg.query<{ email: string }>(
        'SELECT email FROM users WHERE id = $1',
        [dto.userId],
      ),
      this.infra.pg.query<{ slug: string }>(
        'SELECT slug FROM modules WHERE id = $1',
        [dto.moduleId],
      ),
    ]);
    const moduleSlug = targetModRes.rows[0]?.slug ?? null;
    await this.infra.recordAudit(actorId, 'RULE_UPSERTED', moduleSlug, {
      userId: dto.userId,
      targetEmail: targetUserRes.rows[0]?.email ?? null,
      moduleId: dto.moduleId,
      effect: dto.effect,
      accessLevel: dto.accessLevel ?? 'read',
      reason: dto.reason?.trim() ?? '',
    });
    return res.rows[0];
  }

  async deleteRule(actorId: string, id: string) {
    const res = await this.infra.pg.query<{ user_id: string; module_id: string }>(
      `DELETE FROM user_module_rules WHERE id = $1 RETURNING user_id, module_id`,
      [id],
    );
    if (res.rowCount === 0) throw new NotFoundException('Rule not found');
    const deleted = res.rows[0];
    const [targetUserRes, targetModRes] = await Promise.all([
      this.infra.pg.query<{ email: string }>(
        'SELECT email FROM users WHERE id = $1',
        [deleted.user_id],
      ),
      this.infra.pg.query<{ slug: string }>(
        'SELECT slug FROM modules WHERE id = $1',
        [deleted.module_id],
      ),
    ]);
    await this.infra.recordAudit(
      actorId,
      'RULE_DELETED',
      targetModRes.rows[0]?.slug ?? null,
      {
        ...deleted,
        targetEmail: targetUserRes.rows[0]?.email ?? null,
      },
    );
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

  async listSessions() {
    const sessions = await this.authService.listAllActiveSessions();
    if (sessions.length === 0) return [];
    const userIds = Array.from(new Set(sessions.map((s) => s.userId)));
    const usersRes = await this.infra.pg.query<{
      id: string;
      email: string;
      name: string;
      department: string;
    }>(
      `SELECT u.id, u.email, u.name,
              COALESCE(d.name, 'General') AS department
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = ANY($1)`,
      [userIds],
    );
    const userMap = new Map(usersRes.rows.map((u) => [u.id, u]));
    return sessions.map((s) => {
      const u = userMap.get(s.userId);
      return {
        handle: s.handle,
        userId: s.userId,
        email: u?.email ?? 'unknown',
        name: u?.name ?? 'Unknown',
        department: u?.department ?? 'General',
        ip: s.ip,
        userAgent: s.userAgent,
        createdAt: s.createdAt,
      };
    });
  }

  revokeSession(actorId: string, handle: string) {
    return this.authService.revokeSessionByHandle(handle, actorId);
  }

  async listAccessRequests() {
    const res = await this.infra.pg.query(
      `SELECT ar.id, ar.user_id, u.email AS user_email, u.name AS user_name,
              COALESCE(d.name, 'General') AS user_department,
              ar.module_id, m.slug AS module_slug, m.name AS module_name,
              ar.requested_level, ar.reason, ar.status, ar.review_note,
              ar.expires_at, ar.created_at, ar.reviewed_at
       FROM access_requests ar
       JOIN users u ON u.id = ar.user_id
       LEFT JOIN departments d ON d.id = u.department_id
       JOIN modules m ON m.id = ar.module_id
       ORDER BY (CASE WHEN ar.status = 'PENDING' THEN 0 ELSE 1 END), ar.created_at DESC`,
    );
    return res.rows;
  }

  async reviewAccessRequest(
    actorId: string,
    requestId: string,
    dto: {
      decision?: 'APPROVED' | 'REJECTED';
      accessLevel?: AccessLevel;
      expiresAt?: string | null;
      reviewNote?: string;
    },
  ) {
    if (dto.decision !== 'APPROVED' && dto.decision !== 'REJECTED') {
      throw new BadRequestException('decision must be APPROVED or REJECTED');
    }

    const client = await this.infra.pg.connect();
    try {
      await client.query('BEGIN');
      const reqRes = await client.query<{
        id: string;
        user_id: string;
        module_id: string;
        requested_level: AccessLevel;
        reason: string;
        status: string;
      }>('SELECT * FROM access_requests WHERE id = $1 FOR UPDATE', [requestId]);
      const item = reqRes.rows[0];
      if (!item) throw new NotFoundException('Access request not found');
      if (item.status !== 'PENDING') {
        throw new ConflictException('Access request was already reviewed');
      }

      const grantedLevel = dto.accessLevel ?? item.requested_level;
      const expiresAt = dto.expiresAt || null;
      const note = dto.reviewNote?.trim() ?? '';

      await client.query(
        `UPDATE access_requests
         SET status = $2, reviewed_by = $3, review_note = $4, expires_at = $5, reviewed_at = now()
         WHERE id = $1`,
        [requestId, dto.decision, actorId, note, expiresAt],
      );

      if (dto.decision === 'APPROVED') {
        await client.query(
          `INSERT INTO user_module_rules (user_id, module_id, effect, access_level, reason, expires_at)
           VALUES ($1, $2, 'ALLOW', $3, $4, $5)
           ON CONFLICT (user_id, module_id)
           DO UPDATE SET effect = 'ALLOW',
                         access_level = EXCLUDED.access_level,
                         reason = EXCLUDED.reason,
                         expires_at = EXCLUDED.expires_at`,
          [
            item.user_id,
            item.module_id,
            grantedLevel,
            note || item.reason || 'Approved access request',
            expiresAt,
          ],
        );
      }

      const [userRes, modRes] = await Promise.all([
        client.query<{ email: string }>(
          'SELECT email FROM users WHERE id = $1',
          [item.user_id],
        ),
        client.query<{ slug: string }>(
          'SELECT slug FROM modules WHERE id = $1',
          [item.module_id],
        ),
      ]);

      await client.query('COMMIT');
      await this.infra.recordAudit(
        actorId,
        dto.decision === 'APPROVED'
          ? 'ACCESS_REQUEST_APPROVED'
          : 'ACCESS_REQUEST_REJECTED',
        modRes.rows[0]?.slug ?? null,
        {
          targetUserId: item.user_id,
          targetEmail: userRes.rows[0]?.email ?? null,
          accessLevel: grantedLevel,
          reviewNote: note,
        },
      );
      return { ok: true, status: dto.decision };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

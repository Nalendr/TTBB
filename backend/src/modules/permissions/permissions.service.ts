import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InfraService } from '../../database/infra.service';
import { AuthService } from '../auth/auth.service';
import { AccessLevel, PolicyService } from './policy.service';

@Injectable()
export class PermissionsService {
  constructor(
    private readonly infra: InfraService,
    private readonly policy: PolicyService,
    private readonly authService: AuthService,
  ) {}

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

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InfraService } from '../../database/infra.service';
import {
  ensureDepartment,
  HR_UNITS_JSON_SUBQUERY,
  USER_ORG_JOINS_SQL,
} from '../../database/org-schema';
import { AuthService } from '../auth/auth.service';
import { hashPassword } from '../auth/crypto.util';

@Injectable()
export class UsersService {
  constructor(
    private readonly infra: InfraService,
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
        [
          email,
          npk,
          plantCode,
          dto.name.trim(),
          departmentId,
          hashPassword(dto.password),
        ],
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
}

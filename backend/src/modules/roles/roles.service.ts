import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InfraService } from '../../database/infra.service';
import { AccessLevel } from '../permissions/policy.service';

@Injectable()
export class RolesService {
  constructor(private readonly infra: InfraService) {}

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
}

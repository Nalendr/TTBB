import type { Pool } from 'pg';
import { hashPassword } from '../modules/auth/crypto.util';
import { ensureDepartment } from './org-schema';

const QIRA_USERS = [
  {
    npk: '000255',
    email: 'avixleonel@gmail.com',
    name: 'Yopie Nugroho',
    department: 'Quality Assurance',
    plantCode: 'UNIT',
    roleSlug: 'quality',
  },
  {
    npk: '000290',
    email: 'hemspylioneil@gmail.com',
    name: 'Nana Mulyana',
    department: 'Quality Assurance',
    plantCode: 'UNIT',
    roleSlug: 'quality',
  },
  {
    npk: '000001',
    email: '000001@qira.nal.local',
    name: 'Ade Putra',
    department: 'Production',
    plantCode: 'ELECTRIC',
    roleSlug: 'produksi',
  },
  {
    npk: '000002',
    email: '000002@qira.nal.local',
    name: 'Satria',
    department: 'Production',
    plantCode: 'ELECTRIC',
    roleSlug: 'produksi',
  },
  {
    npk: '000003',
    email: '000003@qira.nal.local',
    name: 'Dimas Wahyu S',
    department: 'Production',
    plantCode: 'ELECTRIC',
    roleSlug: 'produksi',
  },
  {
    npk: '000004',
    email: '000004@qira.nal.local',
    name: 'Ridho',
    department: 'Production',
    plantCode: 'ELECTRIC',
    roleSlug: 'produksi',
  },
  {
    npk: '000005',
    email: '000005@qira.nal.local',
    name: 'Kurnia',
    department: 'Production',
    plantCode: 'ELECTRIC',
    roleSlug: 'produksi',
  },
];

export async function seedQiraDirectory(pg: Pool): Promise<void> {
  const client = await pg.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `UPDATE users SET npk = 'ADMIN' WHERE email = 'admin@nal.local' AND npk IS NULL`,
    );

    await client.query(
      `INSERT INTO roles (name, description) VALUES
        ('quality', 'Qira Quality Assurance role'),
        ('produksi', 'Qira Production operator role')
       ON CONFLICT (name) DO NOTHING`,
    );

    const rolesRes = await client.query<{ id: string; name: string }>(
      `SELECT id, name FROM roles WHERE name IN ('admin', 'employee', 'quality', 'produksi')`,
    );
    const roleMap = new Map(rolesRes.rows.map((r) => [r.name, r.id]));

    const qiraBaseUrl = process.env.QIRA_BASE_URL ?? 'http://localhost:3002';
    const qiraRedirectUris = [
      process.env.QIRA_REDIRECT_URI ?? `${qiraBaseUrl}/api/auth/sso/callback`,
      'http://localhost:3000/demo/qira/callback',
    ];

    await client.query(
      `INSERT INTO modules (slug, name, description, base_url, redirect_uris)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (slug) DO UPDATE
       SET base_url = EXCLUDED.base_url,
           redirect_uris = EXCLUDED.redirect_uris`,
      [
        'qira',
        'Qira Quality Portal',
        'Quality inspection, warranty claims, and PICA portal',
        qiraBaseUrl,
        qiraRedirectUris,
      ],
    );

    const modRes = await client.query<{ id: string }>(
      `SELECT id FROM modules WHERE slug = 'qira'`,
    );
    const qiraModId = modRes.rows[0]?.id;
    if (qiraModId) {
      const adminRoleId = roleMap.get('admin');
      const qualityRoleId = roleMap.get('quality');
      const produksiRoleId = roleMap.get('produksi');

      if (adminRoleId) {
        await client.query(
          `INSERT INTO role_module_permissions (role_id, module_id, access_level)
           VALUES ($1, $2, 'admin') ON CONFLICT (role_id, module_id) DO NOTHING`,
          [adminRoleId, qiraModId],
        );
      }
      if (qualityRoleId) {
        await client.query(
          `INSERT INTO role_module_permissions (role_id, module_id, access_level)
           VALUES ($1, $2, 'write') ON CONFLICT (role_id, module_id) DO NOTHING`,
          [qualityRoleId, qiraModId],
        );
      }
      if (produksiRoleId) {
        await client.query(
          `INSERT INTO role_module_permissions (role_id, module_id, access_level)
           VALUES ($1, $2, 'read') ON CONFLICT (role_id, module_id) DO NOTHING`,
          [produksiRoleId, qiraModId],
        );
      }
    }

    for (const u of QIRA_USERS) {
      const deptId = await ensureDepartment(client, u.department);
      const existingUser = await client.query<{ id: string }>(
        `SELECT id FROM users
         WHERE LOWER(email) = LOWER($1) OR UPPER(npk) = UPPER($2)
         ORDER BY (LOWER(email) = LOWER($1)) DESC
         LIMIT 1`,
        [u.email, u.npk],
      );

      let userId = existingUser.rows[0]?.id;
      if (userId) {
        await client.query(
          `UPDATE users
           SET npk = COALESCE(
                 npk,
                 CASE
                   WHEN NOT EXISTS (
                     SELECT 1 FROM users o WHERE UPPER(o.npk) = UPPER($2) AND o.id <> $1
                   ) THEN $2
                   ELSE NULL
                 END
               ),
               department_id = COALESCE(department_id, $3),
               plant_code = COALESCE(plant_code, $4)
           WHERE id = $1`,
          [userId, u.npk, deptId, u.plantCode],
        );
      } else {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO users (email, npk, name, department_id, plant_code, password_hash)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (email) DO NOTHING
           RETURNING id`,
          [
            u.email,
            u.npk,
            u.name,
            deptId,
            u.plantCode,
            hashPassword('User123!'),
          ],
        );
        userId = inserted.rows[0]?.id;
      }

      if (!userId) continue;

      const deptRoleId = roleMap.get(u.roleSlug);
      const empRoleId = roleMap.get('employee');
      if (deptRoleId) {
        await client.query(
          `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [userId, deptRoleId],
        );
      }
      if (empRoleId) {
        await client.query(
          `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [userId, empRoleId],
        );
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

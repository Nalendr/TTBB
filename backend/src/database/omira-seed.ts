import type { Pool } from 'pg';
import { ensureDepartment } from './org-schema';

interface OmiraSeedUser {
  email: string;
  name: string;
  passwordHash: string;
  department: string;
  plantCode: string | null;
  roleSlug: 'omd' | 'omira_user';
}

const OMIRA_USERS: OmiraSeedUser[] = [
  {
    email: 'dwi.h@aiia.co.id',
    name: 'Dwi Haryanto',
    passwordHash: '$2b$12$60l0HFUECdT04SxQ.oPnFOaySqqHQjnLJ1CmIPg3zXvD0PSl8kwLG',
    department: 'OMD',
    plantCode: null,
    roleSlug: 'omd',
  },
  {
    email: 'ramanda_fe@aiia.co.id',
    name: 'Ramanda',
    passwordHash: '$2b$12$OYBOPoINvIQ7mWuzNBaqYe7yy.xwXx0Yqn3UJQaH7SoTvzcHl1wcy',
    department: 'PPIC Body',
    plantCode: 'BODY',
    roleSlug: 'omira_user',
  },
  {
    email: 'ubaydillah@aiia.co.id',
    name: 'Ubaydillah',
    passwordHash: '$2b$12$KRbVEYDYHEKvjH.mOD478OwCBjD05Kzi4Keft2PKGqLeKcr0aqRXK',
    department: 'Assy Body',
    plantCode: 'BODY',
    roleSlug: 'omira_user',
  },
  {
    email: 'marcellino.reyhan@aiia.co.id',
    name: 'Marcellino',
    passwordHash: '$2b$12$/wAgXIWJk7tYQBTJb2Xtw.YS1nSelPK0.WTXGc3C/0E82/esqYZpC',
    department: 'Painting',
    plantCode: 'BODY',
    roleSlug: 'omira_user',
  },
  {
    email: 'taufik.widodo@aiia.co.id',
    name: 'Taufik',
    passwordHash: '$2b$12$fCICORKivCvqoNSzMiEhG.cGfy4LfYvpQi1EBgNewdCb6LWqXZqc2',
    department: 'PPIC Unit',
    plantCode: 'UNIT',
    roleSlug: 'omira_user',
  },
  {
    email: 'teddy@aiia.co.id',
    name: 'Teddy',
    passwordHash: '$2b$12$j80R3Kb9Tv1shz20deAdleJpjhWpnB9JilUYc90g5Pdjb/.acKJDS',
    department: 'Assy Unit',
    plantCode: 'UNIT',
    roleSlug: 'omira_user',
  },
  {
    email: 'anhar.kurniaji@aiia.co.id',
    name: 'Anhar',
    passwordHash: '$2b$12$FfsJT16r8twPkDkGMEBL9eMyXXG.dKw28n42l87pzhJs8Op8HexUe',
    department: 'Machining',
    plantCode: 'UNIT',
    roleSlug: 'omira_user',
  },
  {
    email: 'ade.firmansyah@aiia.co.id',
    name: 'Ade Firmansyah',
    passwordHash: '$2b$12$L3mZTu8mTH86L8UhVr3o/O.jeidOmU01DRMLDGm4y06JhQguz0YFG',
    department: 'Die Casting',
    plantCode: 'UNIT',
    roleSlug: 'omira_user',
  },
  {
    email: 'saiful.safari@aiia.co.id',
    name: 'Saiful',
    passwordHash: '$2b$12$DNWxrnIprCObJZqrVKmYq.4PEA/EKjQdPLR3OxXRjWUhbH8GzR1Yq',
    department: 'Assy Electric',
    plantCode: 'ELECTRIC',
    roleSlug: 'omira_user',
  },
  {
    email: 'widiyan@aiia.co.id',
    name: 'Widiyan',
    passwordHash: '$2b$12$A4A/mLnz7nLo5AYAQLmqBOyXTR/PuRFWetQvoFTx6MlEfaQO1FI62',
    department: 'PPIC Electric',
    plantCode: 'ELECTRIC',
    roleSlug: 'omira_user',
  },
  {
    email: 'aden@aiia.co.id',
    name: 'Aden',
    passwordHash: '$2b$12$LKyK4ra6MwDbmgLGNdVbAubuw9eg636vcDJpz1PyXmgpaVKKvjpWS',
    department: 'Injection',
    plantCode: 'BODY',
    roleSlug: 'omira_user',
  },
  {
    email: 'admin@aiia.co.id',
    name: 'Admin OMD',
    passwordHash: '$2b$12$HDUs91fZEQ/04M6Pz5Too.ptC8Oe.3ObufOTFNliPRJDFAxWCKVDa',
    department: 'OMD',
    plantCode: null,
    roleSlug: 'omd',
  },
  {
    email: 'user@aiia.co.id',
    name: 'User PPIC Body',
    passwordHash: '$2b$12$DipL5xH8CD4BAgmVN3zsae/vouuPTJVtcM4Cav9qb4IQJLI9NiViq',
    department: 'PPIC Body',
    plantCode: 'BODY',
    roleSlug: 'omira_user',
  },
];

export async function seedOmiraDirectory(pg: Pool): Promise<void> {
  const client = await pg.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO roles (name, description) VALUES
        ('omd', 'OMIRA OMD administrator role'),
        ('omira_user', 'OMIRA production line user role')
       ON CONFLICT (name) DO NOTHING`,
    );

    const rolesRes = await client.query<{ id: string; name: string }>(
      `SELECT id, name FROM roles WHERE name IN ('admin', 'omd', 'omira_user')`,
    );
    const roleMap = new Map(rolesRes.rows.map((r) => [r.name, r.id]));

    const omiraBaseUrl = process.env.OMIRA_BASE_URL ?? 'http://localhost:3102';
    const omiraRedirectUris = Array.from(
      new Set([
        process.env.OMIRA_REDIRECT_URI ?? `${omiraBaseUrl}/api/auth/sso/callback`,
        'http://localhost:8081/api/auth/sso/callback',
        'http://localhost:3002/api/auth/sso/callback',
        'http://127.0.0.1:3002/api/auth/sso/callback',
        'http://localhost:3102/api/auth/sso/callback',
      ]),
    );

    await client.query(
      `INSERT INTO modules (slug, name, description, base_url, redirect_uris)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (slug) DO UPDATE
       SET base_url = EXCLUDED.base_url,
           redirect_uris = EXCLUDED.redirect_uris`,
      [
        'omira',
        'OMIRA Portal',
        'Repair order & scrap limit management portal',
        omiraBaseUrl,
        omiraRedirectUris,
      ],
    );

    const modRes = await client.query<{ id: string }>(
      `SELECT id FROM modules WHERE slug = 'omira'`,
    );
    const omiraModId = modRes.rows[0]?.id;
    if (omiraModId) {
      const adminRoleId = roleMap.get('admin');
      const omdRoleId = roleMap.get('omd');
      const userRoleId = roleMap.get('omira_user');

      if (adminRoleId) {
        await client.query(
          `INSERT INTO role_module_permissions (role_id, module_id, access_level)
           VALUES ($1, $2, 'admin') ON CONFLICT (role_id, module_id) DO NOTHING`,
          [adminRoleId, omiraModId],
        );
      }
      if (omdRoleId) {
        await client.query(
          `INSERT INTO role_module_permissions (role_id, module_id, access_level)
           VALUES ($1, $2, 'admin') ON CONFLICT (role_id, module_id) DO NOTHING`,
          [omdRoleId, omiraModId],
        );
      }
      if (userRoleId) {
        await client.query(
          `INSERT INTO role_module_permissions (role_id, module_id, access_level)
           VALUES ($1, $2, 'read') ON CONFLICT (role_id, module_id) DO NOTHING`,
          [userRoleId, omiraModId],
        );
      }
    }

    for (const u of OMIRA_USERS) {
      const deptId = await ensureDepartment(client, u.department);
      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users (email, name, department_id, plant_code, password_hash)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (email) DO NOTHING
         RETURNING id`,
        [u.email, u.name, deptId, u.plantCode, u.passwordHash],
      );

      let userId = userRes.rows[0]?.id;
      if (!userId) {
        const existing = await client.query<{ id: string }>(
          'SELECT id FROM users WHERE email = $1',
          [u.email],
        );
        userId = existing.rows[0]?.id;
      }

      const roleId = roleMap.get(u.roleSlug);
      if (userId && roleId) {
        await client.query(
          `INSERT INTO user_roles (user_id, role_id)
           VALUES ($1, $2) ON CONFLICT (user_id, role_id) DO NOTHING`,
          [userId, roleId],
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

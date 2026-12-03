import type { Pool } from 'pg';
import { hashPassword } from '../auth/crypto.util';

interface DepartmentDef {
  name: string;
  roleSlug: string;
  roleDescription: string;
  moduleSlug: string;
  moduleName: string;
  moduleDescription: string;
  employees: Array<{ email: string; name: string }>;
}

const DEPARTMENTS: DepartmentDef[] = [
  {
    name: 'Engineering',
    roleSlug: 'engineering',
    roleDescription: 'Engineering department access',
    moduleSlug: 'demo-engineering',
    moduleName: 'Engineering Hub',
    moduleDescription: 'Source control, CI/CD pipelines, and architecture docs',
    employees: [
      { email: 'liam.chen@nal.local', name: 'Liam Chen' },
      { email: 'maya.patel@nal.local', name: 'Maya Patel' },
      { email: 'noah.kim@nal.local', name: 'Noah Kim' },
      { email: 'priya.nair@nal.local', name: 'Priya Nair' },
      { email: 'ethan.park@nal.local', name: 'Ethan Park' },
    ],
  },
  {
    name: 'Finance',
    roleSlug: 'finance',
    roleDescription: 'Finance & billing department access',
    moduleSlug: 'demo-billing',
    moduleName: 'Billing Portal',
    moduleDescription: 'Restricted finance & billing website',
    employees: [
      { email: 'olivia.brooks@nal.local', name: 'Olivia Brooks' },
      { email: 'lucas.meyer@nal.local', name: 'Lucas Meyer' },
      { email: 'chloe.reed@nal.local', name: 'Chloe Reed' },
      { email: 'daniel.cruz@nal.local', name: 'Daniel Cruz' },
      { email: 'hannah.foster@nal.local', name: 'Hannah Foster' },
    ],
  },
  {
    name: 'HR',
    roleSlug: 'hr',
    roleDescription: 'Human Resources department access',
    moduleSlug: 'demo-hr',
    moduleName: 'HR Directory',
    moduleDescription: 'Employee records, onboarding, and payroll policies',
    employees: [
      { email: 'sophia.wright@nal.local', name: 'Sophia Wright' },
      { email: 'mason.scott@nal.local', name: 'Mason Scott' },
      { email: 'grace.turner@nal.local', name: 'Grace Turner' },
      { email: 'caleb.adams@nal.local', name: 'Caleb Adams' },
      { email: 'nora.bennett@nal.local', name: 'Nora Bennett' },
    ],
  },
  {
    name: 'Sales',
    roleSlug: 'sales',
    roleDescription: 'Sales & revenue department access',
    moduleSlug: 'demo-sales',
    moduleName: 'Sales CRM',
    moduleDescription: 'Pipeline tracking, customer accounts, and quotes',
    employees: [
      { email: 'ava.morgan@nal.local', name: 'Ava Morgan' },
      { email: 'logan.price@nal.local', name: 'Logan Price' },
      { email: 'zoe.hayes@nal.local', name: 'Zoe Hayes' },
      { email: 'ryan.cooper@nal.local', name: 'Ryan Cooper' },
      { email: 'ella.ward@nal.local', name: 'Ella Ward' },
    ],
  },
  {
    name: 'Operations',
    roleSlug: 'operations',
    roleDescription: 'Operations & logistics department access',
    moduleSlug: 'demo-operations',
    moduleName: 'Operations Console',
    moduleDescription: 'Vendor SLA monitoring, inventory, and incident runbooks',
    employees: [
      { email: 'jack.hughes@nal.local', name: 'Jack Hughes' },
      { email: 'ruby.sullivan@nal.local', name: 'Ruby Sullivan' },
      { email: 'leo.flores@nal.local', name: 'Leo Flores' },
      { email: 'claire.bell@nal.local', name: 'Claire Bell' },
      { email: 'owen.murphy@nal.local', name: 'Owen Murphy' },
    ],
  },
];

export async function seedDepartmentsAndEmployees(pg: Pool): Promise<void> {
  const client = await pg.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `UPDATE users SET department = 'IT Security' WHERE email = 'admin@nal.local' AND department = 'General'`,
    );
    await client.query(
      `UPDATE users SET department = 'Engineering' WHERE email = 'alice@nal.local' AND department = 'General'`,
    );

    const baseRolesRes = await client.query<{ id: string; name: string }>(
      `SELECT id, name FROM roles WHERE name IN ('admin', 'employee')`,
    );
    const adminRoleId = baseRolesRes.rows.find((r) => r.name === 'admin')?.id;
    const employeeRoleId = baseRolesRes.rows.find(
      (r) => r.name === 'employee',
    )?.id;

    const allEmails = DEPARTMENTS.flatMap((d) =>
      d.employees.map((e) => e.email),
    );
    const existingRes = await client.query<{ email: string }>(
      `SELECT email FROM users WHERE email = ANY($1)`,
      [allEmails],
    );
    const existingEmails = new Set(existingRes.rows.map((r) => r.email));

    for (const dept of DEPARTMENTS) {
      await client.query(
        `INSERT INTO roles (name, description) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`,
        [dept.roleSlug, dept.roleDescription],
      );
      const roleRes = await client.query<{ id: string }>(
        `SELECT id FROM roles WHERE name = $1`,
        [dept.roleSlug],
      );
      const deptRoleId = roleRes.rows[0].id;

      await client.query(
        `INSERT INTO modules (slug, name, description, base_url, redirect_uris)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (slug) DO NOTHING`,
        [
          dept.moduleSlug,
          dept.moduleName,
          dept.moduleDescription,
          `http://localhost:3000/demo/${dept.moduleSlug}`,
          [`http://localhost:3000/demo/${dept.moduleSlug}/callback`],
        ],
      );
      const modRes = await client.query<{ id: string }>(
        `SELECT id FROM modules WHERE slug = $1`,
        [dept.moduleSlug],
      );
      const modId = modRes.rows[0].id;

      await client.query(
        `INSERT INTO role_module_permissions (role_id, module_id, access_level)
         VALUES ($1, $2, 'write') ON CONFLICT (role_id, module_id) DO NOTHING`,
        [deptRoleId, modId],
      );
      if (adminRoleId) {
        await client.query(
          `INSERT INTO role_module_permissions (role_id, module_id, access_level)
           VALUES ($1, $2, 'admin') ON CONFLICT (role_id, module_id) DO NOTHING`,
          [adminRoleId, modId],
        );
      }
      if (dept.roleSlug === 'engineering') {
        await client.query(
          `INSERT INTO user_roles (user_id, role_id)
           SELECT id, $1 FROM users WHERE email = 'alice@nal.local'
           ON CONFLICT DO NOTHING`,
          [deptRoleId],
        );
      }

      for (const emp of dept.employees) {
        if (existingEmails.has(emp.email)) continue;

        const inserted = await client.query<{ id: string }>(
          `INSERT INTO users (email, name, department, password_hash)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (email) DO NOTHING
           RETURNING id`,
          [emp.email, emp.name, dept.name, hashPassword('User123!')],
        );
        const userId = inserted.rows[0]?.id;
        if (!userId) continue;

        await client.query(
          `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [userId, deptRoleId],
        );
        if (employeeRoleId) {
          await client.query(
            `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [userId, employeeRoleId],
          );
        }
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

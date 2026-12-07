import type { Pool, PoolClient } from 'pg';

type Queryable = Pick<Pool | PoolClient, 'query'>;

export const ORG_SPLIT_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS divisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hr_id BIGINT UNIQUE,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hr_id BIGINT UNIQUE,
    division_id UUID REFERENCES divisions(id) ON DELETE SET NULL,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    head_npk TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_departments_manual_name
    ON departments (LOWER(name)) WHERE hr_id IS NULL;

  CREATE TABLE IF NOT EXISTS sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hr_id BIGINT UNIQUE,
    department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    head_npk TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS sub_sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hr_id BIGINT UNIQUE,
    section_id UUID REFERENCES sections(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  ALTER TABLE users ADD COLUMN IF NOT EXISTS npk TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS plant_code TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS position TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS org_person_id BIGINT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES companies(id) ON DELETE SET NULL;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS division_id UUID REFERENCES divisions(id) ON DELETE SET NULL;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES departments(id) ON DELETE SET NULL;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS section_id UUID REFERENCES sections(id) ON DELETE SET NULL;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS sub_section_id UUID REFERENCES sub_sections(id) ON DELETE SET NULL;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS is_synthetic_email BOOLEAN NOT NULL DEFAULT false;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_npk ON users (npk) WHERE npk IS NOT NULL;

  CREATE TABLE IF NOT EXISTS user_email_aliases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS user_responsibilities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    hr_employee_id BIGINT,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    division_id UUID REFERENCES divisions(id) ON DELETE SET NULL,
    department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
    section_id UUID REFERENCES sections(id) ON DELETE SET NULL,
    sub_section_id UUID REFERENCES sub_sections(id) ON DELETE SET NULL,
    plant_code TEXT,
    position TEXT,
    is_primary BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_user_resp_user_id ON user_responsibilities (user_id);

  DO $$
  BEGIN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_name = 'users' AND column_name = 'company'
    ) THEN
      INSERT INTO companies (code, name)
      SELECT DISTINCT TRIM(company), TRIM(company)
      FROM users
      WHERE company IS NOT NULL AND TRIM(company) <> ''
      ON CONFLICT (code) DO NOTHING;

      UPDATE users u
      SET company_id = c.id
      FROM companies c
      WHERE u.company IS NOT NULL
        AND TRIM(u.company) <> ''
        AND c.code = TRIM(u.company)
        AND u.company_id IS NULL;
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_name = 'users' AND column_name = 'department'
    ) THEN
      INSERT INTO departments (name)
      SELECT DISTINCT TRIM(department)
      FROM users
      WHERE department IS NOT NULL AND TRIM(department) <> ''
      ON CONFLICT (LOWER(name)) WHERE hr_id IS NULL DO NOTHING;

      UPDATE users u
      SET department_id = d.id
      FROM departments d
      WHERE u.department IS NOT NULL
        AND TRIM(u.department) <> ''
        AND LOWER(d.name) = LOWER(TRIM(u.department))
        AND u.department_id IS NULL;
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_name = 'users' AND column_name = 'email_aliases'
    ) THEN
      INSERT INTO user_email_aliases (user_id, email)
      SELECT u.id, LOWER(TRIM(alias))
      FROM users u, LATERAL unnest(u.email_aliases) AS alias
      WHERE TRIM(alias) <> ''
      ON CONFLICT (email) DO NOTHING;
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_name = 'users' AND column_name = 'hr_units'
    ) THEN
      INSERT INTO user_responsibilities (user_id, hr_employee_id, company_id, department_id, plant_code, position, is_primary)
      SELECT u.id,
             NULLIF(unit->>'employee_id', '')::bigint,
             c.id,
             d.id,
             NULLIF(unit->>'plant_code', ''),
             NULLIF(unit->>'position', ''),
             (idx = 1)
      FROM users u,
           LATERAL jsonb_array_elements(u.hr_units) WITH ORDINALITY AS arr(unit, idx)
      LEFT JOIN companies c ON c.code = NULLIF(unit->>'company', '')
      LEFT JOIN departments d ON LOWER(d.name) = LOWER(COALESCE(unit->>'department', '')) AND d.hr_id IS NULL
      WHERE jsonb_typeof(u.hr_units) = 'array'
        AND NOT EXISTS (SELECT 1 FROM user_responsibilities ur WHERE ur.user_id = u.id);
    END IF;

    ALTER TABLE users
      DROP COLUMN IF EXISTS company,
      DROP COLUMN IF EXISTS division,
      DROP COLUMN IF EXISTS department,
      DROP COLUMN IF EXISTS section,
      DROP COLUMN IF EXISTS sub_section,
      DROP COLUMN IF EXISTS hr_units,
      DROP COLUMN IF EXISTS email_aliases;
  END $$;
`;

export async function ensureDepartment(
  db: Queryable,
  rawName?: string | null,
): Promise<string> {
  const name = rawName?.trim() || 'General';
  const existing = await db.query<{ id: string }>(
    `SELECT id FROM departments
     WHERE LOWER(name) = LOWER($1)
     ORDER BY (hr_id IS NULL) DESC
     LIMIT 1`,
    [name],
  );
  if (existing.rows[0]?.id) return existing.rows[0].id;

  const inserted = await db.query<{ id: string }>(
    `INSERT INTO departments (name)
     VALUES ($1)
     ON CONFLICT (LOWER(name)) WHERE hr_id IS NULL
     DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [name],
  );
  return inserted.rows[0].id;
}

export const USER_ORG_JOINS_SQL = `
  LEFT JOIN companies c ON c.id = u.company_id
  LEFT JOIN divisions dv ON dv.id = u.division_id
  LEFT JOIN departments d ON d.id = u.department_id
  LEFT JOIN sections s ON s.id = u.section_id
  LEFT JOIN sub_sections ss ON ss.id = u.sub_section_id
`;

export const HR_UNITS_JSON_SUBQUERY = `
  COALESCE(
    (
      SELECT json_agg(
        json_build_object(
          'employee_id', urp.hr_employee_id,
          'company', uc.code,
          'plant_code', urp.plant_code,
          'division', udv.name,
          'department', COALESCE(ud.name, 'General'),
          'section', us.name,
          'sub_section', uss.name,
          'position', urp.position
        )
        ORDER BY urp.is_primary DESC, urp.created_at ASC
      )
      FROM user_responsibilities urp
      LEFT JOIN companies uc ON uc.id = urp.company_id
      LEFT JOIN divisions udv ON udv.id = urp.division_id
      LEFT JOIN departments ud ON ud.id = urp.department_id
      LEFT JOIN sections us ON us.id = urp.section_id
      LEFT JOIN sub_sections uss ON uss.id = urp.sub_section_id
      WHERE urp.user_id = u.id
    ),
    '[]'::json
  ) AS hr_units
`;

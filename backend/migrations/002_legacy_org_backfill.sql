-- 002_legacy_org_backfill.sql
-- Idempotent backfill and cleanup for pre-split users columns (no-op on fresh databases).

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

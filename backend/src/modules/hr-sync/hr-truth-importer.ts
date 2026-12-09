import * as fs from 'node:fs';
import type { Pool, PoolClient } from 'pg';
import { hashPassword, isBcryptHash } from '../auth/crypto.util';
import { ensureDepartment, ORG_SPLIT_SCHEMA_SQL } from '../../database/org-schema';

type SqlPrimitive = string | number | null;
export type HrSqlRow = Record<string, SqlPrimitive>;
type SqlRow = HrSqlRow;

const TRUTH_TABLES = new Set([
  'users',
  'employees',
  'plants',
  'divisions',
  'departments',
  'sections',
  'sub_sections',
  'sub_sub_sections',
  'org_people',
  'org_person_employees',
  'org_unit_assignments',
  'employee_departments',
  'employee_sections',
]);

export const HR_TRUTH_TABLE_NAMES = Array.from(TRUTH_TABLES);

const SUFFIX_NAME_RE = /\s-\s*(AIIA|AII|AIISH|AIIAIRL|HRD|OMD|PC|CAI|BE|EC|MP|PM|PQD|NSD|RND|PIA|SMD|CC|IA|SCP|CCE|QSA|TPS|ISO|PP|3P)\b/i;
const SUFFIX_EMAIL_RE = /\.(omd|pc|cai|hrd|aiipc|be|mp|pm)@/i;

export interface HrImportSummary {
  tablesParsed: Record<string, number>;
  canonicalUsersProcessed: number;
  inserted: number;
  updated: number;
  npkOnlyProvisioned: number;
  mergedMultiHatAccounts: number;
  retiredDemoUsers: number;
  deactivatedUserIds: string[];
  warnings: string[];
}

function num(val: SqlPrimitive | undefined): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : null;
}

function str(val: SqlPrimitive | undefined): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s.length > 0 ? s : null;
}

function parseSqlToken(raw: string): SqlPrimitive {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toUpperCase() === 'NULL') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

/**
 * Extracts only Section-A IAM truth table INSERT statements from a mysqldump file,
 * ignoring HR/LMS/competency/talent tables completely.
 */
export function parseHrTruthDump(sql: string): Map<string, SqlRow[]> {
  const tables = new Map<string, SqlRow[]>();
  const prefix = 'INSERT INTO `';
  let cursor = 0;

  while (cursor < sql.length) {
    const start = sql.indexOf(prefix, cursor);
    if (start === -1) break;

    if (start > 0 && sql[start - 1] !== '\n' && sql[start - 1] !== '\r') {
      cursor = start + prefix.length;
      continue;
    }

    const nameStart = start + prefix.length;
    const nameEnd = sql.indexOf('`', nameStart);
    if (nameEnd === -1) break;

    const tableName = sql.slice(nameStart, nameEnd);
    cursor = nameEnd + 1;
    if (!TRUTH_TABLES.has(tableName)) {
      continue;
    }

    const colOpen = sql.indexOf('(', cursor);
    const colClose = colOpen === -1 ? -1 : sql.indexOf(')', colOpen);
    if (colOpen === -1 || colClose === -1) break;

    const cols = sql
      .slice(colOpen + 1, colClose)
      .split(',')
      .map((c) => c.trim().replace(/^`|`$/g, ''));

    const valuesIdx = sql.indexOf('VALUES', colClose);
    if (valuesIdx === -1) break;

    let i = valuesIdx + 'VALUES'.length;
    const rows = tables.get(tableName) ?? [];

    let inString = false;
    let inTuple = false;
    let currentTuple: SqlPrimitive[] = [];
    let currentToken = '';
    let tokenWasQuoted = false;

    const pushToken = () => {
      if (tokenWasQuoted) {
        currentTuple.push(currentToken);
      } else {
        currentTuple.push(parseSqlToken(currentToken));
      }
      currentToken = '';
      tokenWasQuoted = false;
    };

    while (i < sql.length) {
      const ch = sql[i];

      if (inString) {
        if (ch === '\\' && i + 1 < sql.length) {
          const next = sql[i + 1];
          const unescaped: Record<string, string> = {
            n: '\n',
            r: '\r',
            t: '\t',
            '0': '\0',
            '\\': '\\',
            "'": "'",
            '"': '"',
          };
          currentToken += unescaped[next] ?? next;
          i += 2;
          continue;
        }
        if (ch === "'" && sql[i + 1] === "'") {
          currentToken += "'";
          i += 2;
          continue;
        }
        if (ch === "'") {
          inString = false;
          i += 1;
          continue;
        }
        currentToken += ch;
        i += 1;
        continue;
      }

      if (ch === "'") {
        inString = true;
        tokenWasQuoted = true;
        currentToken = '';
        i += 1;
        continue;
      }

      if (!inTuple) {
        if (ch === '(') {
          inTuple = true;
          currentTuple = [];
          currentToken = '';
          tokenWasQuoted = false;
        } else if (ch === ';') {
          i += 1;
          break;
        }
        i += 1;
        continue;
      }

      if (ch === ',') {
        pushToken();
      } else if (ch === ')') {
        pushToken();
        inTuple = false;
        if (currentTuple.length === cols.length) {
          const row: SqlRow = {};
          for (let c = 0; c < cols.length; c += 1) {
            row[cols[c]] = currentTuple[c];
          }
          rows.push(row);
        }
      } else if (!tokenWasQuoted) {
        currentToken += ch;
      }

      i += 1;
    }

    tables.set(tableName, rows);
    cursor = i;
  }

  return tables;
}

function derivePlantCode(candidates: Array<string | null>): 'UNIT' | 'BODY' | 'ELECTRIC' | null {
  for (const raw of candidates) {
    if (!raw) continue;
    const upper = raw.toUpperCase();
    if (upper.includes('ELECTRIC')) return 'ELECTRIC';
    if (upper.includes('BODY')) return 'BODY';
    if (upper.includes('UNIT')) return 'UNIT';
  }
  return null;
}

function hasRoleSuffix(name: string | null, email: string | null): boolean {
  if (name && SUFFIX_NAME_RE.test(name)) return true;
  if (email && SUFFIX_EMAIL_RE.test(email)) return true;
  return false;
}

function indexById(rows: SqlRow[]): Map<number, SqlRow> {
  const map = new Map<number, SqlRow>();
  for (const r of rows) {
    const id = num(r.id);
    if (id !== null) map.set(id, r);
  }
  return map;
}

interface ResolvedOrg {
  company: string | null;
  plantCode: 'UNIT' | 'BODY' | 'ELECTRIC' | null;
  divisionHrId: number | null;
  departmentHrId: number | null;
  sectionHrId: number | null;
  subSectionHrId: number | null;
  division: string | null;
  department: string | null;
  section: string | null;
  subSection: string | null;
}

function buildOrgResolver(tables: Map<string, SqlRow[]>) {
  const plants = indexById(tables.get('plants') ?? []);
  const divisions = indexById(tables.get('divisions') ?? []);
  const departments = indexById(tables.get('departments') ?? []);
  const sections = indexById(tables.get('sections') ?? []);
  const subSections = indexById(tables.get('sub_sections') ?? []);
  const subSubSections = indexById(tables.get('sub_sub_sections') ?? []);

  const empDeptMap = new Map<number, number[]>();
  for (const r of tables.get('employee_departments') ?? []) {
    const eid = num(r.employee_id);
    const did = num(r.department_id);
    if (eid !== null && did !== null) {
      const list = empDeptMap.get(eid) ?? [];
      list.push(did);
      empDeptMap.set(eid, list);
    }
  }

  const empSecMap = new Map<number, number[]>();
  for (const r of tables.get('employee_sections') ?? []) {
    const eid = num(r.employee_id);
    const sid = num(r.section_id);
    if (eid !== null && sid !== null) {
      const list = empSecMap.get(eid) ?? [];
      list.push(sid);
      empSecMap.set(eid, list);
    }
  }

  const unitAssignByEmp = new Map<number, Array<{ unitType: string; unitId: number }>>();
  for (const r of tables.get('org_unit_assignments') ?? []) {
    const eid = num(r.employee_id);
    const uid = num(r.unit_id);
    const unitType = str(r.unit_type)?.toLowerCase();
    const effectiveUntil = str(r.effective_until);
    if (eid !== null && uid !== null && unitType && !effectiveUntil) {
      const list = unitAssignByEmp.get(eid) ?? [];
      list.push({ unitType, unitId: uid });
      unitAssignByEmp.set(eid, list);
    }
  }

  const leadSubSecByEmp = new Map<number, number>();
  for (const [id, r] of subSections) {
    for (const key of ['leader_id', 'supervisor_id']) {
      const eid = num(r[key]);
      if (eid !== null && !leadSubSecByEmp.has(eid)) leadSubSecByEmp.set(eid, id);
    }
  }
  const leadSecByEmp = new Map<number, number>();
  for (const [id, r] of sections) {
    const eid = num(r.supervisor_id);
    if (eid !== null && !leadSecByEmp.has(eid)) leadSecByEmp.set(eid, id);
  }
  const leadDeptByEmp = new Map<number, number>();
  for (const [id, r] of departments) {
    const eid = num(r.manager_id);
    if (eid !== null && !leadDeptByEmp.has(eid)) leadDeptByEmp.set(eid, id);
  }
  const leadDivByEmp = new Map<number, number>();
  for (const [id, r] of divisions) {
    const eid = num(r.gm_id);
    if (eid !== null && !leadDivByEmp.has(eid)) leadDivByEmp.set(eid, id);
  }
  const leadPlantByEmp = new Map<number, number>();
  for (const [id, r] of plants) {
    const eid = num(r.director_id);
    if (eid !== null && !leadPlantByEmp.has(eid)) leadPlantByEmp.set(eid, id);
  }

  return function resolveEmployeeOrg(emp: SqlRow): ResolvedOrg {
    const empId = num(emp.id) ?? -1;
    let subSectionId = num(emp.sub_section_id);
    const subSubSectionId = num(emp.sub_sub_section_id);
    if (subSectionId === null && subSubSectionId !== null) {
      subSectionId = num(subSubSections.get(subSubSectionId)?.sub_section_id);
    }

    const assigns = unitAssignByEmp.get(empId) ?? [];
    const findAssign = (t: string) => assigns.find((a) => a.unitType === t)?.unitId ?? null;

    if (subSectionId === null) {
      subSectionId = findAssign('sub_section') ?? leadSubSecByEmp.get(empId) ?? null;
    }

    const subSecRow = subSectionId !== null ? subSections.get(subSectionId) : undefined;
    let sectionId =
      num(subSecRow?.section_id) ??
      empSecMap.get(empId)?.[0] ??
      findAssign('section') ??
      leadSecByEmp.get(empId) ??
      null;

    const secRow = sectionId !== null ? sections.get(sectionId) : undefined;
    let departmentId =
      num(secRow?.department_id) ??
      empDeptMap.get(empId)?.[0] ??
      findAssign('department') ??
      leadDeptByEmp.get(empId) ??
      null;

    const deptRow = departmentId !== null ? departments.get(departmentId) : undefined;
    let divisionId =
      num(deptRow?.division_id) ??
      findAssign('division') ??
      leadDivByEmp.get(empId) ??
      null;

    const divRow = divisionId !== null ? divisions.get(divisionId) : undefined;
    const plantId =
      num(divRow?.plant_id) ??
      findAssign('plant') ??
      leadPlantByEmp.get(empId) ??
      null;

    const plantRow = plantId !== null ? plants.get(plantId) : undefined;

    const company =
      str(emp.company_name) ??
      str(deptRow?.company) ??
      str(secRow?.company) ??
      str(divRow?.company) ??
      str(plantRow?.company) ??
      null;

    const subSection = str(subSecRow?.name);
    const section = str(secRow?.name);
    const division = str(divRow?.name);
    const plant = str(plantRow?.name);
    const department =
      str(deptRow?.name) ??
      str(emp.function) ??
      division ??
      plant ??
      'General';

    const plantCode = derivePlantCode([
      subSection,
      section,
      department,
      division,
      plant,
    ]);

    return {
      company,
      plantCode,
      divisionHrId: divisionId,
      departmentHrId: departmentId,
      sectionHrId: sectionId,
      subSectionHrId: subSectionId,
      division,
      department: department ?? 'General',
      section,
      subSection,
    };
  };
}

export async function importHrTruthDump(
  pg: Pool,
  dumpPath: string,
  options: { retireDemoUsers?: boolean } = {},
): Promise<HrImportSummary> {
  const sql = fs.readFileSync(dumpPath, 'utf8');
  const tables = parseHrTruthDump(sql);
  return syncHrTruthTables(pg, tables, options);
}

export async function syncHrTruthTables(
  pg: Pool,
  tables: Map<string, HrSqlRow[]>,
  options: { retireDemoUsers?: boolean } = {},
): Promise<HrImportSummary> {
  const resolveOrg = buildOrgResolver(tables);

  const hrUsers = indexById(tables.get('users') ?? []);
  const employees = tables.get('employees') ?? [];
  const orgPeople = tables.get('org_people') ?? [];
  const orgPersonEmployees = tables.get('org_person_employees') ?? [];

  const primaryEmpToPerson = new Map<number, number>();
  const empToPerson = new Map<number, number>();
  for (const p of orgPeople) {
    const pid = num(p.id);
    const primaryEmpId = num(p.primary_employee_id);
    if (pid !== null && primaryEmpId !== null) {
      primaryEmpToPerson.set(primaryEmpId, pid);
      empToPerson.set(primaryEmpId, pid);
    }
  }
  for (const link of orgPersonEmployees) {
    const pid = num(link.person_id);
    const eid = num(link.employee_id);
    if (pid !== null && eid !== null) {
      empToPerson.set(eid, pid);
    }
  }

  const warnings: string[] = [];
  const byNpk = new Map<string, SqlRow[]>();

  for (const emp of employees) {
    const npkRaw = str(emp.npk);
    if (!npkRaw) {
      warnings.push(`Skipped employee id=${emp.id}: missing npk`);
      continue;
    }
    const npk = npkRaw.toUpperCase();
    const list = byNpk.get(npk) ?? [];
    list.push(emp);
    byNpk.set(npk, list);
  }

  let inserted = 0;
  let updated = 0;
  let npkOnlyProvisioned = 0;
  let mergedMultiHatAccounts = 0;
  let retiredDemoUsers = 0;
  const deactivatedUserIds: string[] = [];

  const client: PoolClient = await pg.connect();
  try {
    await client.query('BEGIN');
    await client.query(ORG_SPLIT_SCHEMA_SQL);

    const empNpkById = new Map<number, string>();
    for (const emp of employees) {
      const id = num(emp.id);
      const npkVal = str(emp.npk)?.toUpperCase();
      if (id !== null && npkVal) empNpkById.set(id, npkVal);
    }

    const companyMap = new Map<string, string>();
    const companySeeds: Array<[string, string]> = [
      ['AII', 'PT Aisin Indonesia'],
      ['AIIA', 'PT Aisin Indonesia Automotive'],
    ];
    for (const [code, name] of companySeeds) {
      const res = await client.query<{ id: string }>(
        `INSERT INTO companies (code, name) VALUES ($1, $2)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [code, name],
      );
      companyMap.set(code, res.rows[0].id);
    }

    const ensureCompany = async (code: string | null): Promise<string | null> => {
      if (!code) return null;
      const upper = code.trim().toUpperCase();
      if (!upper) return null;
      const cached = companyMap.get(upper);
      if (cached) return cached;
      const res = await client.query<{ id: string }>(
        `INSERT INTO companies (code, name) VALUES ($1, $1)
         ON CONFLICT (code) DO UPDATE SET code = EXCLUDED.code
         RETURNING id`,
        [upper],
      );
      companyMap.set(upper, res.rows[0].id);
      return res.rows[0].id;
    };

    const divisionMap = new Map<number, string>();
    for (const d of tables.get('divisions') ?? []) {
      const hrId = num(d.id);
      const name = str(d.name);
      if (hrId === null || !name) continue;
      const compId = await ensureCompany(str(d.company));
      const res = await client.query<{ id: string }>(
        `INSERT INTO divisions (hr_id, company_id, name, is_active)
         VALUES ($1, $2, $3, true)
         ON CONFLICT (hr_id) DO UPDATE
           SET company_id = EXCLUDED.company_id,
               name = EXCLUDED.name,
               is_active = true
         RETURNING id`,
        [hrId, compId, name],
      );
      divisionMap.set(hrId, res.rows[0].id);
    }

    const departmentMap = new Map<number, string>();
    for (const d of tables.get('departments') ?? []) {
      const hrId = num(d.id);
      const name = str(d.name);
      if (hrId === null || !name) continue;
      const divHrId = num(d.division_id);
      const divId = divHrId !== null ? divisionMap.get(divHrId) ?? null : null;
      const compId = await ensureCompany(str(d.company));
      const mgrId = num(d.manager_id);
      const headNpk = mgrId !== null ? empNpkById.get(mgrId) ?? null : null;
      const res = await client.query<{ id: string }>(
        `INSERT INTO departments (hr_id, division_id, company_id, name, head_npk, is_active)
         VALUES ($1, $2, $3, $4, $5, true)
         ON CONFLICT (hr_id) DO UPDATE
           SET division_id = EXCLUDED.division_id,
               company_id = EXCLUDED.company_id,
               name = EXCLUDED.name,
               head_npk = EXCLUDED.head_npk,
               is_active = true
         RETURNING id`,
        [hrId, divId, compId, name, headNpk],
      );
      departmentMap.set(hrId, res.rows[0].id);
    }

    const sectionMap = new Map<number, string>();
    for (const s of tables.get('sections') ?? []) {
      const hrId = num(s.id);
      const name = str(s.name);
      if (hrId === null || !name) continue;
      const deptHrId = num(s.department_id);
      const deptId = deptHrId !== null ? departmentMap.get(deptHrId) ?? null : null;
      const supId = num(s.supervisor_id);
      const headNpk = supId !== null ? empNpkById.get(supId) ?? null : null;
      const res = await client.query<{ id: string }>(
        `INSERT INTO sections (hr_id, department_id, name, head_npk, is_active)
         VALUES ($1, $2, $3, $4, true)
         ON CONFLICT (hr_id) DO UPDATE
           SET department_id = EXCLUDED.department_id,
               name = EXCLUDED.name,
               head_npk = EXCLUDED.head_npk,
               is_active = true
         RETURNING id`,
        [hrId, deptId, name, headNpk],
      );
      sectionMap.set(hrId, res.rows[0].id);
    }

    const subSectionMap = new Map<number, string>();
    for (const ss of tables.get('sub_sections') ?? []) {
      const hrId = num(ss.id);
      const name = str(ss.name);
      if (hrId === null || !name) continue;
      const secHrId = num(ss.section_id);
      const secId = secHrId !== null ? sectionMap.get(secHrId) ?? null : null;
      const res = await client.query<{ id: string }>(
        `INSERT INTO sub_sections (hr_id, section_id, name, is_active)
         VALUES ($1, $2, $3, true)
         ON CONFLICT (hr_id) DO UPDATE
           SET section_id = EXCLUDED.section_id,
               name = EXCLUDED.name,
               is_active = true
         RETURNING id`,
        [hrId, secId, name],
      );
      subSectionMap.set(hrId, res.rows[0].id);
    }

    const fallbackDeptCache = new Map<string, string>();
    const resolveOrgFkIds = async (org: ResolvedOrg) => {
      const companyId = await ensureCompany(org.company);
      const divisionId =
        org.divisionHrId !== null ? divisionMap.get(org.divisionHrId) ?? null : null;
      let departmentId =
        org.departmentHrId !== null
          ? departmentMap.get(org.departmentHrId) ?? null
          : null;
      if (!departmentId) {
        const key = (org.department ?? 'General').toLowerCase();
        departmentId = fallbackDeptCache.get(key) ?? null;
        if (!departmentId) {
          departmentId = await ensureDepartment(client, org.department ?? 'General');
          fallbackDeptCache.set(key, departmentId);
        }
      }
      const sectionId =
        org.sectionHrId !== null ? sectionMap.get(org.sectionHrId) ?? null : null;
      const subSectionId =
        org.subSectionHrId !== null
          ? subSectionMap.get(org.subSectionHrId) ?? null
          : null;
      return { companyId, divisionId, departmentId, sectionId, subSectionId };
    };

    await client.query(
      `INSERT INTO roles (name, description) VALUES ('employee', 'Standard employee role') ON CONFLICT (name) DO NOTHING`,
    );
    const empRoleRes = await client.query<{ id: string }>(
      `SELECT id FROM roles WHERE name = 'employee'`,
    );
    const employeeRoleId = empRoleRes.rows[0]?.id ?? null;

    if (options.retireDemoUsers) {
      const retiredRes = await client.query(
        `UPDATE users
         SET is_active = false
         WHERE is_active = true
           AND LOWER(email) LIKE '%@nal.local'
           AND LOWER(email) <> 'admin@nal.local'
           AND LOWER(email) NOT LIKE '%@qira.nal.local'`,
      );
      retiredDemoUsers = retiredRes.rowCount ?? 0;
    }

    for (const [npk, group] of byNpk) {
      if (group.length > 1) {
        mergedMultiHatAccounts += 1;
      }

      const sorted = [...group].sort((a, b) => {
        const aEmpId = num(a.id) ?? Number.MAX_SAFE_INTEGER;
        const bEmpId = num(b.id) ?? Number.MAX_SAFE_INTEGER;
        const aPrimaryPerson = primaryEmpToPerson.has(aEmpId) ? 0 : 1;
        const bPrimaryPerson = primaryEmpToPerson.has(bEmpId) ? 0 : 1;
        if (aPrimaryPerson !== bPrimaryPerson) return aPrimaryPerson - bPrimaryPerson;

        const aActive = num(a.is_active) === 1 ? 0 : 1;
        const bActive = num(b.is_active) === 1 ? 0 : 1;
        if (aActive !== bActive) return aActive - bActive;

        const aUserId = num(a.user_id);
        const bUserId = num(b.user_id);
        const aHasUser = aUserId !== null && hrUsers.has(aUserId) ? 0 : 1;
        const bHasUser = bUserId !== null && hrUsers.has(bUserId) ? 0 : 1;
        if (aHasUser !== bHasUser) return aHasUser - bHasUser;

        const aHrUser = aUserId !== null ? hrUsers.get(aUserId) : undefined;
        const bHrUser = bUserId !== null ? hrUsers.get(bUserId) : undefined;
        const aSuf = hasRoleSuffix(
          str(a.name) ?? str(aHrUser?.name),
          str(aHrUser?.email),
        )
          ? 1
          : 0;
        const bSuf = hasRoleSuffix(
          str(b.name) ?? str(bHrUser?.name),
          str(bHrUser?.email),
        )
          ? 1
          : 0;
        if (aSuf !== bSuf) return aSuf - bSuf;

        const aOrder = aUserId ?? Number.MAX_SAFE_INTEGER;
        const bOrder = bUserId ?? Number.MAX_SAFE_INTEGER;
        if (aOrder !== bOrder) return aOrder - bOrder;

        return aEmpId - bEmpId;
      });

      const primary = sorted[0];
      const primaryEmpId = num(primary.id) ?? 0;
      const primaryUserId = num(primary.user_id);
      const primaryHrUser =
        primaryUserId !== null ? hrUsers.get(primaryUserId) : undefined;
      const orgPersonId = empToPerson.get(primaryEmpId) ?? null;

      if (group.length > 1 && orgPersonId === null) {
        warnings.push(
          `Merged npk=${npk} (${group.length} rows) via heuristic outside org_people`,
        );
      }

      const primaryOrg = resolveOrg(primary);
      const rawHrEmail = str(primaryHrUser?.email)?.toLowerCase() ?? null;
      const isSyntheticEmail = !rawHrEmail;
      let targetEmail = rawHrEmail ?? `${npk.toLowerCase()}@no-email.local`;

      const displayName = (
        str(primary.name) ??
        str(primaryHrUser?.name) ??
        `Employee ${npk}`
      ).replace(SUFFIX_NAME_RE, '').trim();
      const position = str(primary.position);
      const isActive = group.some((r) => num(r.is_active) === 1);

      const aliasSet = new Set<string>();
      for (const empRow of group) {
        const uid = num(empRow.user_id);
        const uRow = uid !== null ? hrUsers.get(uid) : undefined;
        const altEmail = str(uRow?.email)?.toLowerCase();
        if (altEmail && altEmail !== targetEmail) {
          aliasSet.add(altEmail);
        }
      }

      const unitRows = group.some((r) => num(r.is_active) === 1)
        ? group.filter((r) => num(r.is_active) === 1)
        : [primary];

      const primaryFks = await resolveOrgFkIds(primaryOrg);

      const existingRes = await client.query<{
        id: string;
        email: string;
        password_hash: string;
        is_synthetic_email: boolean;
        is_active: boolean;
      }>(
        `SELECT id, email, password_hash, is_synthetic_email, is_active
         FROM users
         WHERE UPPER(npk) = UPPER($1) OR LOWER(email) = LOWER($2)
         ORDER BY (UPPER(npk) = UPPER($1)) DESC
         LIMIT 1`,
        [npk, targetEmail],
      );
      const existing = existingRes.rows[0];

      const hrPassword = str(primaryHrUser?.password);
      let userId: string | undefined;

      if (existing) {
        if (existing.is_active && !isActive) {
          deactivatedUserIds.push(existing.id);
        }
        let finalEmail = existing.email;
        let finalSynthetic = existing.is_synthetic_email;

        if (!isSyntheticEmail && rawHrEmail && rawHrEmail !== existing.email.toLowerCase()) {
          const collision = await client.query<{ id: string }>(
            `SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2 LIMIT 1`,
            [rawHrEmail, existing.id],
          );
          if (collision.rowCount === 0) {
            finalEmail = rawHrEmail;
            finalSynthetic = false;
            if (!existing.is_synthetic_email && !existing.email.endsWith('@qira.nal.local')) {
              aliasSet.add(existing.email.toLowerCase());
            }
          } else {
            aliasSet.add(rawHrEmail);
            warnings.push(
              `Email collision for npk=${npk} (${rawHrEmail}); kept ${existing.email} and added alias`,
            );
          }
        }

        const shouldUpdatePassword =
          Boolean(hrPassword) &&
          isBcryptHash(existing.password_hash) &&
          hrPassword !== existing.password_hash;

        await client.query(
          `UPDATE users
           SET npk = $2,
               email = $3,
               name = $4,
               company_id = $5,
               plant_code = $6,
               division_id = $7,
               department_id = $8,
               section_id = $9,
               sub_section_id = $10,
               position = $11,
               org_person_id = $12,
               is_synthetic_email = $13,
               is_active = $14,
               password_hash = CASE WHEN $15 THEN $16 ELSE password_hash END
           WHERE id = $1`,
          [
            existing.id,
            npk,
            finalEmail,
            displayName,
            primaryFks.companyId,
            primaryOrg.plantCode,
            primaryFks.divisionId,
            primaryFks.departmentId,
            primaryFks.sectionId,
            primaryFks.subSectionId,
            position,
            orgPersonId,
            finalSynthetic,
            isActive,
            shouldUpdatePassword,
            hrPassword ?? existing.password_hash,
          ],
        );

        userId = existing.id;
        updated += 1;
      } else {
        const collision = await client.query<{ id: string }>(
          `SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
          [targetEmail],
        );
        let finalSynthetic = isSyntheticEmail;
        if ((collision.rowCount ?? 0) > 0) {
          aliasSet.add(targetEmail);
          targetEmail = `${npk.toLowerCase()}@no-email.local`;
          finalSynthetic = true;
          warnings.push(
            `Email ${rawHrEmail} already used; provisioned npk=${npk} with ${targetEmail}`,
          );
        }

        const isNpkOnly = !hrPassword;
        const initialHash = hrPassword ?? hashPassword(npk);
        if (isNpkOnly) npkOnlyProvisioned += 1;

        const created = await client.query<{ id: string }>(
          `INSERT INTO users (
             email, npk, name, company_id, plant_code, division_id, department_id,
             section_id, sub_section_id, position, org_person_id,
             password_hash, must_change_password, is_synthetic_email, is_active
           )
           VALUES (
             $1, $2, $3, $4, $5, $6, $7,
             $8, $9, $10, $11,
             $12, $13, $14, $15
           )
           RETURNING id`,
          [
            targetEmail,
            npk,
            displayName,
            primaryFks.companyId,
            primaryOrg.plantCode,
            primaryFks.divisionId,
            primaryFks.departmentId,
            primaryFks.sectionId,
            primaryFks.subSectionId,
            position,
            orgPersonId,
            initialHash,
            isNpkOnly,
            finalSynthetic,
            isActive,
          ],
        );

        userId = created.rows[0]?.id;
        inserted += 1;
      }

      if (userId) {
        if (employeeRoleId) {
          await client.query(
            `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [userId, employeeRoleId],
          );
        }

        await client.query(`DELETE FROM user_email_aliases WHERE user_id = $1`, [
          userId,
        ]);
        for (const alias of aliasSet) {
          await client.query(
            `INSERT INTO user_email_aliases (user_id, email)
             VALUES ($1, $2)
             ON CONFLICT (email) DO NOTHING`,
            [userId, alias],
          );
        }

        await client.query(`DELETE FROM user_responsibilities WHERE user_id = $1`, [
          userId,
        ]);
        for (let idx = 0; idx < unitRows.length; idx += 1) {
          const row = unitRows[idx];
          const org = resolveOrg(row);
          const fks = await resolveOrgFkIds(org);
          await client.query(
            `INSERT INTO user_responsibilities (
               user_id, hr_employee_id, company_id, division_id, department_id,
               section_id, sub_section_id, plant_code, position, is_primary, is_active
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              userId,
              num(row.id),
              fks.companyId,
              fks.divisionId,
              fks.departmentId,
              fks.sectionId,
              fks.subSectionId,
              org.plantCode,
              str(row.position),
              idx === 0,
              num(row.is_active) === 1,
            ],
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

  const tablesParsed: Record<string, number> = {};
  for (const [k, v] of tables) {
    tablesParsed[k] = v.length;
  }

  return {
    tablesParsed,
    canonicalUsersProcessed: byNpk.size,
    inserted,
    updated,
    npkOnlyProvisioned,
    mergedMultiHatAccounts,
    retiredDemoUsers,
    deactivatedUserIds,
    warnings,
  };
}

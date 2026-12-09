import { Injectable } from '@nestjs/common';
import { InfraService } from '../../database/infra.service';

export type AccessLevel = 'read' | 'write' | 'admin';

export interface ModuleRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  base_url: string;
  redirect_uris: string[];
  is_active: boolean;
}

export interface AccessDecision {
  allowed: boolean;
  accessLevel: AccessLevel | null;
  source: 'CUSTOM_ALLOW' | 'CUSTOM_DENY' | 'RBAC' | 'INACTIVE' | 'NO_PERMISSION';
  reason: string;
}

export interface UserModuleView extends ModuleRecord {
  decision: AccessDecision;
}

const LEVEL_RANK: Record<AccessLevel, number> = {
  read: 1,
  write: 2,
  admin: 3,
};

export function resolvePolicy(params: {
  userActive: boolean;
  moduleActive: boolean;
  customRule?: {
    effect: 'ALLOW' | 'DENY';
    access_level: AccessLevel;
    reason: string;
    expires_at: string | Date | null;
  } | null;
  roleAccessLevels: AccessLevel[];
}): AccessDecision {
  if (!params.userActive || !params.moduleActive) {
    return {
      allowed: false,
      accessLevel: null,
      source: 'INACTIVE',
      reason: !params.userActive ? 'User account is inactive' : 'Module is inactive',
    };
  }

  const rule = params.customRule;
  const ruleActive =
    rule != null &&
    (rule.expires_at == null || new Date(rule.expires_at).getTime() > Date.now());

  if (ruleActive && rule) {
    if (rule.effect === 'DENY') {
      return {
        allowed: false,
        accessLevel: null,
        source: 'CUSTOM_DENY',
        reason: rule.reason || 'Explicitly denied by custom user rule',
      };
    }
    return {
      allowed: true,
      accessLevel: rule.access_level,
      source: 'CUSTOM_ALLOW',
      reason: rule.reason || 'Explicitly granted by custom user rule',
    };
  }

  if (params.roleAccessLevels.length > 0) {
    const highest = params.roleAccessLevels.reduce((best, cur) =>
      LEVEL_RANK[cur] > LEVEL_RANK[best] ? cur : best,
    );
    return {
      allowed: true,
      accessLevel: highest,
      source: 'RBAC',
      reason: 'Granted via role permission',
    };
  }

  return {
    allowed: false,
    accessLevel: null,
    source: 'NO_PERMISSION',
    reason: 'No role permission or custom allow rule',
  };
}

@Injectable()
export class PolicyService {
  constructor(private readonly infra: InfraService) {}

  async evaluateAccess(
    userId: string,
    moduleSlug: string,
  ): Promise<{ module: ModuleRecord | null; decision: AccessDecision }> {
    const userRes = await this.infra.pg.query<{ is_active: boolean }>(
      'SELECT is_active FROM users WHERE id = $1',
      [userId],
    );
    const user = userRes.rows[0];

    const modRes = await this.infra.pg.query<ModuleRecord>(
      `SELECT id, slug, name, description, base_url, redirect_uris, is_active
       FROM modules WHERE slug = $1`,
      [moduleSlug],
    );
    const mod = modRes.rows[0] ?? null;
    if (!mod) {
      return {
        module: null,
        decision: {
          allowed: false,
          accessLevel: null,
          source: 'NO_PERMISSION',
          reason: 'Module not found',
        },
      };
    }

    const [ruleRes, rbacRes] = await Promise.all([
      this.infra.pg.query<{
        effect: 'ALLOW' | 'DENY';
        access_level: AccessLevel;
        reason: string;
        expires_at: Date | null;
      }>(
        `SELECT effect, access_level, reason, expires_at
         FROM user_module_rules
         WHERE user_id = $1 AND module_id = $2`,
        [userId, mod.id],
      ),
      this.infra.pg.query<{ access_level: AccessLevel }>(
        `SELECT rmp.access_level
         FROM user_roles ur
         JOIN role_module_permissions rmp ON rmp.role_id = ur.role_id
         WHERE ur.user_id = $1 AND rmp.module_id = $2`,
        [userId, mod.id],
      ),
    ]);

    const decision = resolvePolicy({
      userActive: Boolean(user?.is_active),
      moduleActive: mod.is_active,
      customRule: ruleRes.rows[0] ?? null,
      roleAccessLevels: rbacRes.rows.map((r) => r.access_level),
    });

    return { module: mod, decision };
  }

  async listUserModules(userId: string): Promise<UserModuleView[]> {
    const [userRes, modsRes, rulesRes, rbacRes] = await Promise.all([
      this.infra.pg.query<{ is_active: boolean }>(
        'SELECT is_active FROM users WHERE id = $1',
        [userId],
      ),
      this.infra.pg.query<ModuleRecord>(
        `SELECT id, slug, name, description, base_url, redirect_uris, is_active
         FROM modules ORDER BY name ASC`,
      ),
      this.infra.pg.query<{
        module_id: string;
        effect: 'ALLOW' | 'DENY';
        access_level: AccessLevel;
        reason: string;
        expires_at: Date | null;
      }>(
        `SELECT module_id, effect, access_level, reason, expires_at
         FROM user_module_rules WHERE user_id = $1`,
        [userId],
      ),
      this.infra.pg.query<{ module_id: string; access_level: AccessLevel }>(
        `SELECT rmp.module_id, rmp.access_level
         FROM user_roles ur
         JOIN role_module_permissions rmp ON rmp.role_id = ur.role_id
         WHERE ur.user_id = $1`,
        [userId],
      ),
    ]);

    const userActive = Boolean(userRes.rows[0]?.is_active);
    const rulesByMod = new Map(rulesRes.rows.map((r) => [r.module_id, r]));
    const rbacByMod = new Map<string, AccessLevel[]>();
    for (const row of rbacRes.rows) {
      const list = rbacByMod.get(row.module_id) ?? [];
      list.push(row.access_level);
      rbacByMod.set(row.module_id, list);
    }

    return modsRes.rows.map((mod) => ({
      ...mod,
      decision: resolvePolicy({
        userActive,
        moduleActive: mod.is_active,
        customRule: rulesByMod.get(mod.id) ?? null,
        roleAccessLevels: rbacByMod.get(mod.id) ?? [],
      }),
    }));
  }

  async explainAccess(userId: string, moduleId: string) {
    const [userRes, modRes, ruleRes, rbacRes] = await Promise.all([
      this.infra.pg.query<{
        id: string;
        email: string;
        name: string;
        department: string;
        is_active: boolean;
      }>(
        `SELECT u.id, u.email, u.name,
                COALESCE(d.name, 'General') AS department,
                u.is_active
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         WHERE u.id = $1`,
        [userId],
      ),
      this.infra.pg.query<ModuleRecord>(
        `SELECT id, slug, name, description, base_url, redirect_uris, is_active
         FROM modules WHERE id = $1`,
        [moduleId],
      ),
      this.infra.pg.query<{
        effect: 'ALLOW' | 'DENY';
        access_level: AccessLevel;
        reason: string;
        expires_at: Date | null;
      }>(
        `SELECT effect, access_level, reason, expires_at
         FROM user_module_rules
         WHERE user_id = $1 AND module_id = $2`,
        [userId, moduleId],
      ),
      this.infra.pg.query<{ role_name: string; access_level: AccessLevel }>(
        `SELECT r.name AS role_name, rmp.access_level
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         JOIN role_module_permissions rmp ON rmp.role_id = ur.role_id
         WHERE ur.user_id = $1 AND rmp.module_id = $2
         ORDER BY r.name ASC`,
        [userId, moduleId],
      ),
    ]);

    const user = userRes.rows[0] ?? null;
    const mod = modRes.rows[0] ?? null;
    const rule = ruleRes.rows[0] ?? null;
    const isExpired = Boolean(
      rule?.expires_at && new Date(rule.expires_at).getTime() <= Date.now(),
    );

    const decision = resolvePolicy({
      userActive: Boolean(user?.is_active),
      moduleActive: Boolean(mod?.is_active),
      customRule: rule,
      roleAccessLevels: rbacRes.rows.map((r) => r.access_level),
    });

    return {
      user,
      module: mod,
      customRule: rule ? { ...rule, is_expired: isExpired } : null,
      matchedRoles: rbacRes.rows,
      decision,
    };
  }
}

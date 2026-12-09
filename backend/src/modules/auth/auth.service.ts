import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  forwardRef,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { authConfig } from '../../config/auth.config';
import { securityConfig } from '../../config/security.config';
import { InfraService } from '../../database/infra.service';
import {
  HR_UNITS_JSON_SUBQUERY,
  USER_ORG_JOINS_SQL,
} from '../../database/org-schema';
import {
  AccessLevel,
  PolicyService,
  UserModuleView,
} from '../permissions/policy.service';
import {
  hashPassword,
  isBcryptHash,
  randomToken,
  verifyPassword,
} from './crypto.util';

export const SESSION_COOKIE = authConfig().sessionCookie;

export interface HrUnitClaim {
  employee_id: number;
  company: string | null;
  plant_code: string | null;
  division: string | null;
  department: string | null;
  section: string | null;
  sub_section: string | null;
  position: string | null;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  npk: string | null;
  plant_code: string | null;
  company: string | null;
  position: string | null;
  division: string | null;
  section: string | null;
  sub_section: string | null;
  hr_units: HrUnitClaim[];
  must_change_password: boolean;
  is_synthetic_email: boolean;
  name: string;
  department: string;
  is_active: boolean;
  roles: string[];
}

export interface StoredSession {
  handle: string;
  userId: string;
  ip: string;
  userAgent: string;
  createdAt: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly infra: InfraService,
    @Inject(forwardRef(() => PolicyService))
    private readonly policy: PolicyService,
  ) {}

  async login(
    identifier: string,
    password: string,
    meta: { ip?: string; userAgent?: string } = {},
  ): Promise<{ sid: string; user: AuthenticatedUser }> {
    const rawIdentifier = identifier.trim();
    const normalizedEmail = rawIdentifier.toLowerCase();
    const ip = meta.ip || 'unknown';
    const userAgent = (meta.userAgent || 'Unknown client').slice(0, 200);
    const { loginRateLimitWindowSec, loginRateLimitMaxAttempts } =
      securityConfig();
    const { sessionTtlSec } = authConfig();
    const rlKey = `iam:rl:login:${normalizedEmail}:${ip}`;

    const attemptsRaw = await this.infra.redis.get(rlKey);
    if (attemptsRaw && Number(attemptsRaw) >= loginRateLimitMaxAttempts) {
      await this.infra.recordAudit(null, 'LOGIN_RATE_LIMITED', null, {
        email: normalizedEmail,
        ip,
      });
      throw new HttpException(
        'Too many failed login attempts. Try again in 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const res = await this.infra.pg.query<{
      id: string;
      email: string;
      name: string;
      password_hash: string;
      is_active: boolean;
    }>(
      `SELECT u.id, u.email, u.name, u.password_hash, u.is_active
       FROM users u
       LEFT JOIN user_email_aliases uea ON uea.user_id = u.id
       WHERE LOWER(u.email) = $1
          OR LOWER(uea.email) = $1
          OR (u.npk IS NOT NULL AND UPPER(u.npk) = UPPER($2))
       ORDER BY (LOWER(u.email) = $1) DESC
       LIMIT 1`,
      [normalizedEmail, rawIdentifier],
    );

    const row = res.rows[0];
    const userRlKey = row ? `iam:rl:user:${row.id}:${ip}` : null;
    if (userRlKey) {
      const userAttemptsRaw = await this.infra.redis.get(userRlKey);
      if (
        userAttemptsRaw &&
        Number(userAttemptsRaw) >= loginRateLimitMaxAttempts
      ) {
        await this.infra.recordAudit(row.id, 'LOGIN_RATE_LIMITED', null, {
          email: normalizedEmail,
          ip,
        });
        throw new HttpException(
          'Too many failed login attempts. Try again in 15 minutes.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    if (!row || !verifyPassword(password, row.password_hash)) {
      const count = await this.infra.redis.incr(rlKey);
      if (count === 1) {
        await this.infra.redis.expire(rlKey, loginRateLimitWindowSec);
      }
      if (userRlKey) {
        const uCount = await this.infra.redis.incr(userRlKey);
        if (uCount === 1) {
          await this.infra.redis.expire(userRlKey, loginRateLimitWindowSec);
        }
      }
      await this.infra.recordAudit(row?.id ?? null, 'LOGIN_FAILED', null, {
        email: normalizedEmail,
        ip,
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!row.is_active) {
      await this.infra.recordAudit(row.id, 'LOGIN_BLOCKED_INACTIVE', null, {
        email: normalizedEmail,
        ip,
      });
      throw new UnauthorizedException('User account is inactive');
    }

    if (isBcryptHash(row.password_hash)) {
      await this.infra.pg.query(
        'UPDATE users SET password_hash = $2 WHERE id = $1',
        [row.id, hashPassword(password)],
      );
    }

    await this.infra.redis.del(rlKey, ...(userRlKey ? [userRlKey] : []));

    const sid = randomToken(32);
    const handle = randomToken(12);
    const session: StoredSession = {
      handle,
      userId: row.id,
      ip,
      userAgent,
      createdAt: new Date().toISOString(),
    };

    await this.infra.redis
      .multi()
      .set(`iam:sess:${sid}`, JSON.stringify(session), 'EX', sessionTtlSec)
      .set(`iam:sess_handle:${handle}`, sid, 'EX', sessionTtlSec)
      .sadd(`iam:user_sess:${row.id}`, sid)
      .expire(`iam:user_sess:${row.id}`, sessionTtlSec)
      .exec();

    const user = await this.loadUserById(row.id);
    if (!user) throw new UnauthorizedException('User not found');

    await this.infra.recordAudit(user.id, 'LOGIN_SUCCESS', null, {
      email: user.email,
      ip,
    });
    return { sid, user };
  }

  async logout(sid: string | undefined, userId?: string): Promise<void> {
    if (sid) {
      await this.deleteSessionBySid(sid);
    }
    if (userId) {
      await this.infra.recordAudit(userId, 'LOGOUT');
    }
  }

  async deleteSessionBySid(sid: string): Promise<void> {
    const raw = await this.infra.redis.get(`iam:sess:${sid}`);
    const multi = this.infra.redis.multi().del(`iam:sess:${sid}`);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<StoredSession>;
        if (parsed.handle) multi.del(`iam:sess_handle:${parsed.handle}`);
        if (parsed.userId) multi.srem(`iam:user_sess:${parsed.userId}`, sid);
      } catch {
        // ignore corrupt session JSON
      }
    }
    await multi.exec();
  }

  async revokeSessionByHandle(
    handle: string,
    actorId: string,
    requireOwnerId?: string,
  ): Promise<{ revokedUserId: string }> {
    const sid = await this.infra.redis.get(`iam:sess_handle:${handle}`);
    if (!sid) throw new NotFoundException('Active session not found');

    const raw = await this.infra.redis.get(`iam:sess:${sid}`);
    const parsed = raw ? (JSON.parse(raw) as Partial<StoredSession>) : null;
    if (requireOwnerId && parsed?.userId !== requireOwnerId) {
      throw new ForbiddenException('Cannot revoke another user session');
    }

    await this.deleteSessionBySid(sid);
    await this.infra.recordAudit(actorId, 'SESSION_REVOKED', null, {
      handle,
      targetUserId: parsed?.userId ?? null,
    });
    return { revokedUserId: parsed?.userId ?? '' };
  }

  async revokeUserSessions(userId: string): Promise<void> {
    const sids = await this.infra.redis.smembers(`iam:user_sess:${userId}`);
    for (const sid of sids) {
      await this.deleteSessionBySid(sid);
    }
    await this.infra.redis.del(`iam:user_sess:${userId}`);
  }

  async listUserSessions(userId: string, currentSid?: string) {
    const sids = await this.infra.redis.smembers(`iam:user_sess:${userId}`);
    const result: Array<{
      handle: string;
      ip: string;
      userAgent: string;
      createdAt: string;
      isCurrent: boolean;
    }> = [];

    for (const sid of sids) {
      const raw = await this.infra.redis.get(`iam:sess:${sid}`);
      if (!raw) {
        await this.infra.redis.srem(`iam:user_sess:${userId}`, sid);
        continue;
      }
      const parsed = JSON.parse(raw) as StoredSession;
      result.push({
        handle: parsed.handle,
        ip: parsed.ip,
        userAgent: parsed.userAgent,
        createdAt: parsed.createdAt,
        isCurrent: sid === currentSid,
      });
    }

    return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listAllActiveSessions(): Promise<Array<StoredSession>> {
    const keys: string[] = [];
    let cursor = '0';
    do {
      const [next, batch] = await this.infra.redis.scan(
        cursor,
        'MATCH',
        'iam:sess:*',
        'COUNT',
        100,
      );
      cursor = next;
      keys.push(...batch);
    } while (cursor !== '0');

    if (keys.length === 0) return [];
    const values = await this.infra.redis.mget(...keys);
    const sessions: StoredSession[] = [];
    for (const val of values) {
      if (!val) continue;
      try {
        const parsed = JSON.parse(val) as StoredSession;
        if (parsed.handle && parsed.userId) sessions.push(parsed);
      } catch {
        // skip invalid entry
      }
    }
    return sessions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ ok: true }> {
    if (newPassword.length < 8) {
      throw new BadRequestException(
        'New password must be at least 8 characters',
      );
    }
    const res = await this.infra.pg.query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id = $1',
      [userId],
    );
    const row = res.rows[0];
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    await this.infra.pg.query(
      'UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1',
      [userId, hashPassword(newPassword)],
    );
    await this.infra.recordAudit(userId, 'PASSWORD_CHANGED');
    return { ok: true };
  }

  async listMyAccessRequests(userId: string) {
    const res = await this.infra.pg.query(
      `SELECT ar.id, ar.module_id, m.slug AS module_slug, m.name AS module_name,
              ar.requested_level, ar.reason, ar.status, ar.review_note,
              ar.expires_at, ar.created_at, ar.reviewed_at
       FROM access_requests ar
       JOIN modules m ON m.id = ar.module_id
       WHERE ar.user_id = $1
       ORDER BY ar.created_at DESC`,
      [userId],
    );
    return res.rows;
  }

  async createAccessRequest(
    userId: string,
    dto: { moduleId?: string; requestedLevel?: AccessLevel; reason?: string },
  ) {
    if (!dto.moduleId) {
      throw new BadRequestException('moduleId is required');
    }
    const modRes = await this.infra.pg.query<{ id: string; slug: string }>(
      'SELECT id, slug FROM modules WHERE id = $1',
      [dto.moduleId],
    );
    const mod = modRes.rows[0];
    if (!mod) throw new NotFoundException('Application not found');

    const pending = await this.infra.pg.query(
      `SELECT id FROM access_requests WHERE user_id = $1 AND module_id = $2 AND status = 'PENDING'`,
      [userId, mod.id],
    );
    if ((pending.rowCount ?? 0) > 0) {
      throw new ConflictException(
        'A pending access request already exists for this application',
      );
    }

    const res = await this.infra.pg.query(
      `INSERT INTO access_requests (user_id, module_id, requested_level, reason)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [
        userId,
        mod.id,
        dto.requestedLevel ?? 'read',
        dto.reason?.trim() ?? '',
      ],
    );
    await this.infra.recordAudit(userId, 'ACCESS_REQUEST_CREATED', mod.slug, {
      requestedLevel: dto.requestedLevel ?? 'read',
      reason: dto.reason?.trim() ?? '',
    });
    return res.rows[0];
  }

  async getSessionUser(sid: string | undefined): Promise<AuthenticatedUser | null> {
    if (!sid) return null;
    const raw = await this.infra.redis.get(`iam:sess:${sid}`);
    if (!raw) return null;

    try {
      const parsed = JSON.parse(raw) as { userId?: string };
      if (!parsed.userId) return null;
      const user = await this.loadUserById(parsed.userId);
      if (!user || !user.is_active) {
        await this.deleteSessionBySid(sid);
        return null;
      }
      return user;
    } catch {
      return null;
    }
  }

  async getMe(user: AuthenticatedUser): Promise<{
    user: AuthenticatedUser;
    modules: UserModuleView[];
  }> {
    const modules = await this.policy.listUserModules(user.id);
    return { user, modules };
  }

  async getSessionHandle(sid: string | undefined): Promise<string | null> {
    if (!sid) return null;
    const raw = await this.infra.redis.get(`iam:sess:${sid}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredSession>;
      return parsed.handle ?? null;
    } catch {
      return null;
    }
  }

  async isSsoSessionActive(
    userId: string,
    handle?: string,
  ): Promise<boolean> {
    const res = await this.infra.pg.query<{ is_active: boolean }>(
      'SELECT is_active FROM users WHERE id = $1',
      [userId],
    );
    if (!res.rows[0]?.is_active) return false;
    if (handle) {
      const exists = await this.infra.redis.exists(`iam:sess_handle:${handle}`);
      if (exists !== 1) return false;
    }
    return true;
  }

  async loadUserById(userId: string): Promise<AuthenticatedUser | null> {
    const res = await this.infra.pg.query<{
      id: string;
      email: string;
      npk: string | null;
      plant_code: string | null;
      company: string | null;
      position: string | null;
      division: string | null;
      section: string | null;
      sub_section: string | null;
      hr_units: HrUnitClaim[];
      must_change_password: boolean;
      is_synthetic_email: boolean;
      name: string;
      department: string;
      is_active: boolean;
      roles: string[];
    }>(
      `SELECT u.id, u.email, u.npk, u.plant_code, c.code AS company, u.position,
              dv.name AS division, s.name AS section, ss.name AS sub_section,
              u.must_change_password, u.is_synthetic_email,
              u.name, COALESCE(d.name, 'General') AS department, u.is_active,
              ${HR_UNITS_JSON_SUBQUERY},
              COALESCE(
                (
                  SELECT array_agg(r.name ORDER BY r.name ASC)
                  FROM user_roles ur
                  JOIN roles r ON r.id = ur.role_id
                  WHERE ur.user_id = u.id
                ),
                '{}'
              ) AS roles
       FROM users u
       ${USER_ORG_JOINS_SQL}
       WHERE u.id = $1`,
      [userId],
    );
    return res.rows[0] ?? null;
  }
}

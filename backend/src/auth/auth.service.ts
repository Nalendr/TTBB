import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InfraService } from '../infra.service';
import { PolicyService, UserModuleView } from '../iam/policy.service';
import { randomToken, verifyPassword } from './crypto.util';

export const SESSION_COOKIE = 'iam_sid';
const SESSION_TTL_SEC = 60 * 60 * 24;

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  department: string;
  is_active: boolean;
  roles: string[];
}

@Injectable()
export class AuthService {
  constructor(
    private readonly infra: InfraService,
    private readonly policy: PolicyService,
  ) {}

  async login(
    email: string,
    password: string,
  ): Promise<{ sid: string; user: AuthenticatedUser }> {
    const normalizedEmail = email.trim().toLowerCase();
    const res = await this.infra.pg.query<{
      id: string;
      email: string;
      name: string;
      password_hash: string;
      is_active: boolean;
    }>(
      `SELECT id, email, name, password_hash, is_active FROM users WHERE email = $1`,
      [normalizedEmail],
    );

    const row = res.rows[0];
    if (!row || !verifyPassword(password, row.password_hash)) {
      await this.infra.recordAudit(row?.id ?? null, 'LOGIN_FAILED', null, {
        email: normalizedEmail,
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!row.is_active) {
      await this.infra.recordAudit(row.id, 'LOGIN_BLOCKED_INACTIVE', null, {
        email: normalizedEmail,
      });
      throw new UnauthorizedException('User account is inactive');
    }

    const sid = randomToken(32);
    await this.infra.redis.set(
      `iam:sess:${sid}`,
      JSON.stringify({ userId: row.id }),
      'EX',
      SESSION_TTL_SEC,
    );

    const user = await this.loadUserById(row.id);
    if (!user) throw new UnauthorizedException('User not found');

    await this.infra.recordAudit(user.id, 'LOGIN_SUCCESS', null, {
      email: user.email,
    });
    return { sid, user };
  }

  async logout(sid: string | undefined, userId?: string): Promise<void> {
    if (sid) {
      await this.infra.redis.del(`iam:sess:${sid}`);
    }
    if (userId) {
      await this.infra.recordAudit(userId, 'LOGOUT');
    }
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
        await this.infra.redis.del(`iam:sess:${sid}`);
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

  async loadUserById(userId: string): Promise<AuthenticatedUser | null> {
    const res = await this.infra.pg.query<{
      id: string;
      email: string;
      name: string;
      department: string;
      is_active: boolean;
      roles: string[];
    }>(
      `SELECT u.id, u.email, u.name, u.department, u.is_active,
              COALESCE(array_agg(r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       WHERE u.id = $1
       GROUP BY u.id`,
      [userId],
    );
    return res.rows[0] ?? null;
  }
}

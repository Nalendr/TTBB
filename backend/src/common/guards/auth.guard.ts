import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  AuthService,
  AuthenticatedUser,
  SESSION_COOKIE,
} from '../../modules/auth/auth.service';

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
  sessionId?: string;
}

export function extractCookie(
  cookieHeader: string | undefined,
  name: string,
): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const sid = extractCookie(req.headers.cookie, SESSION_COOKIE);
    const user = await this.authService.getSessionUser(sid);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    req.user = user;
    req.sessionId = sid;
    return true;
  }
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const sid = extractCookie(req.headers.cookie, SESSION_COOKIE);
    const user = await this.authService.getSessionUser(sid);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    if (!user.roles.includes('admin')) {
      throw new ForbiddenException('Admin role required');
    }
    req.user = user;
    req.sessionId = sid;
    return true;
  }
}

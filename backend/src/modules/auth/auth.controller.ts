import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  AuthGuard,
  AuthedRequest,
  extractCookie,
} from '../../common/guards/auth.guard';
import { appConfig } from '../../config/app.config';
import { securityConfig } from '../../config/security.config';
import { AccessLevel } from '../permissions/policy.service';
import {
  AuthenticatedUser,
  AuthService,
  SESSION_COOKIE,
} from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  async login(
    @Body() body: { email?: string; password?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!body?.email || !body?.password) {
      throw new BadRequestException('Email and password are required');
    }

    const ip =
      (appConfig().trustProxy
        ? (req.headers['x-forwarded-for'] as string | undefined)
            ?.split(',')[0]
            ?.trim()
        : undefined) || req.ip;
    const userAgent = req.headers['user-agent'];

    const { sid, user } = await this.authService.login(
      body.email,
      body.password,
      { ip, userAgent },
    );
    res.cookie(SESSION_COOKIE, sid, {
      httpOnly: true,
      sameSite: 'lax',
      secure: securityConfig().cookieSecure,
      path: '/',
      maxAge: 1000 * 60 * 60 * 24,
    });

    return { user };
  }

  @Post('logout')
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const sid = extractCookie(req.headers.cookie, SESSION_COOKIE);
    const user = await this.authService.getSessionUser(sid);
    await this.authService.logout(sid, user?.id);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user);
  }

  @Get('sessions')
  @UseGuards(AuthGuard)
  sessions(@Req() req: AuthedRequest, @CurrentUser() user: AuthenticatedUser) {
    return this.authService.listUserSessions(user.id, req.sessionId);
  }

  @Delete('sessions/:handle')
  @UseGuards(AuthGuard)
  revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('handle') handle: string,
  ) {
    return this.authService.revokeSessionByHandle(handle, user.id, user.id);
  }

  @Post('change-password')
  @UseGuards(AuthGuard)
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { currentPassword?: string; newPassword?: string },
  ) {
    if (!body?.currentPassword || !body?.newPassword) {
      throw new BadRequestException(
        'currentPassword and newPassword are required',
      );
    }
    return this.authService.changePassword(
      user.id,
      body.currentPassword,
      body.newPassword,
    );
  }

  @Get('access-requests')
  @UseGuards(AuthGuard)
  listMyAccessRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.listMyAccessRequests(user.id);
  }

  @Post('access-requests')
  @UseGuards(AuthGuard)
  createAccessRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: {
      moduleId?: string;
      requestedLevel?: AccessLevel;
      reason?: string;
    },
  ) {
    return this.authService.createAccessRequest(user.id, body ?? {});
  }
}

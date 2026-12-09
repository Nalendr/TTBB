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
import { AccessLevel } from '../iam/policy.service';
import { AuthGuard, AuthedRequest, extractCookie } from './auth.guard';
import { AuthService, SESSION_COOKIE } from './auth.service';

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
      (process.env.TRUST_PROXY === 'true'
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
    const secureCookie =
      process.env.COOKIE_SECURE === 'true' ||
      process.env.NODE_ENV === 'production';
    res.cookie(SESSION_COOKIE, sid, {
      httpOnly: true,
      sameSite: 'lax',
      secure: secureCookie,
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
  me(@Req() req: AuthedRequest) {
    return this.authService.getMe(req.user!);
  }

  @Get('sessions')
  @UseGuards(AuthGuard)
  sessions(@Req() req: AuthedRequest) {
    return this.authService.listUserSessions(req.user!.id, req.sessionId);
  }

  @Delete('sessions/:handle')
  @UseGuards(AuthGuard)
  revokeSession(
    @Req() req: AuthedRequest,
    @Param('handle') handle: string,
  ) {
    return this.authService.revokeSessionByHandle(
      handle,
      req.user!.id,
      req.user!.id,
    );
  }

  @Post('change-password')
  @UseGuards(AuthGuard)
  changePassword(
    @Req() req: AuthedRequest,
    @Body() body: { currentPassword?: string; newPassword?: string },
  ) {
    if (!body?.currentPassword || !body?.newPassword) {
      throw new BadRequestException(
        'currentPassword and newPassword are required',
      );
    }
    return this.authService.changePassword(
      req.user!.id,
      body.currentPassword,
      body.newPassword,
    );
  }

  @Get('access-requests')
  @UseGuards(AuthGuard)
  listMyAccessRequests(@Req() req: AuthedRequest) {
    return this.authService.listMyAccessRequests(req.user!.id);
  }

  @Post('access-requests')
  @UseGuards(AuthGuard)
  createAccessRequest(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      moduleId?: string;
      requestedLevel?: AccessLevel;
      reason?: string;
    },
  ) {
    return this.authService.createAccessRequest(req.user!.id, body);
  }
}

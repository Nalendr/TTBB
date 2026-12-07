import { Body, Controller, Get, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { extractCookie } from '../auth/auth.guard';
import { SESSION_COOKIE } from '../auth/auth.service';
import { SsoService } from './sso.service';

@Controller('sso')
export class SsoController {
  constructor(private readonly ssoService: SsoService) {}

  @Get('.well-known/openid-configuration')
  discovery() {
    return this.ssoService.getDiscovery();
  }

  @Get('.well-known/jwks.json')
  jwks() {
    return this.ssoService.getJwks();
  }

  @Get('authorize')
  async authorize(
    @Query('client_id') clientId: string | undefined,
    @Query('redirect_uri') redirectUri: string | undefined,
    @Query('response_type') responseType: string | undefined,
    @Query('state') state: string | undefined,
    @Query('code_challenge') codeChallenge: string | undefined,
    @Query('code_challenge_method') codeChallengeMethod: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const sid = extractCookie(req.headers.cookie, SESSION_COOKIE);
    const queryIdx = req.originalUrl.indexOf('?');
    const originalQuery =
      queryIdx === -1 ? '' : req.originalUrl.slice(queryIdx + 1);

    const target = await this.ssoService.authorize({
      sid,
      clientId,
      redirectUri,
      responseType,
      state,
      codeChallenge,
      codeChallengeMethod,
      originalQuery,
    });
    return res.redirect(target);
  }

  @Post('token')
  token(
    @Body()
    body: {
      grant_type?: string;
      code?: string;
      redirect_uri?: string;
      client_id?: string;
      code_verifier?: string;
    },
  ) {
    return this.ssoService.exchangeToken(body ?? {});
  }

  @Get('userinfo')
  userinfo(@Req() req: Request) {
    return this.ssoService.userinfo(req.headers.authorization);
  }

  @Get('session-active')
  sessionActive(
    @Query('sub') sub: string | undefined,
    @Query('handle') handle: string | undefined,
    @Query('client_id') clientId: string | undefined,
  ) {
    return this.ssoService.isSessionActive(sub, handle, clientId || 'qira');
  }

  @Get('user-policy')
  userPolicy(
    @Query('user_id') userId: string | undefined,
    @Query('npk') npk: string | undefined,
    @Query('email') email: string | undefined,
    @Query('client_id') clientId: string | undefined,
  ) {
    return this.ssoService.evaluateUserPolicy({
      userId,
      npk,
      email,
      clientId: clientId || 'qira',
    });
  }
}

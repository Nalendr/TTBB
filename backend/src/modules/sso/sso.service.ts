import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { JsonWebKey } from 'node:crypto';
import { authConfig } from '../../config/auth.config';
import { InfraService } from '../../database/infra.service';
import { AuthService } from '../auth/auth.service';
import {
  extractJwtKid,
  randomToken,
  signRs256Jwt,
  verifyRs256Jwt,
  verifyS256Challenge,
} from '../auth/crypto.util';
import { PolicyService } from '../permissions/policy.service';

interface AuthCodePayload {
  userId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  accessLevel: string;
  iamHandle?: string | null;
}

@Injectable()
export class SsoService {
  constructor(
    private readonly infra: InfraService,
    private readonly authService: AuthService,
    private readonly policy: PolicyService,
  ) {}

  private issuer(): string {
    return authConfig().ssoIssuer;
  }

  private frontendUrl(): string {
    return authConfig().frontendUrl;
  }

  getDiscovery() {
    const base = `${this.issuer()}/api/sso`;
    return {
      issuer: this.issuer(),
      authorization_endpoint: `${base}/authorize`,
      token_endpoint: `${base}/token`,
      userinfo_endpoint: `${base}/userinfo`,
      jwks_uri: `${base}/.well-known/jwks.json`,
      response_types_supported: ['code'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256'],
      code_challenge_methods_supported: ['S256'],
    };
  }

  async getJwks() {
    const res = await this.infra.pg.query<{ public_jwk: JsonWebKey }>(
      'SELECT public_jwk FROM signing_keys ORDER BY created_at DESC',
    );
    return { keys: res.rows.map((r) => r.public_jwk) };
  }

  async authorize(params: {
    sid: string | undefined;
    clientId?: string;
    redirectUri?: string;
    responseType?: string;
    state?: string;
    codeChallenge?: string;
    codeChallengeMethod?: string;
    originalQuery: string;
  }): Promise<string> {
    if (!params.clientId || !params.redirectUri) {
      throw new BadRequestException('client_id and redirect_uri are required');
    }
    if (params.responseType && params.responseType !== 'code') {
      throw new BadRequestException('Only response_type=code is supported');
    }
    if (!params.codeChallenge || params.codeChallengeMethod !== 'S256') {
      throw new BadRequestException(
        'PKCE code_challenge with code_challenge_method=S256 is required',
      );
    }

    const modRes = await this.infra.pg.query<{
      id: string;
      slug: string;
      name: string;
      redirect_uris: string[];
      is_active: boolean;
    }>(
      'SELECT id, slug, name, redirect_uris, is_active FROM modules WHERE slug = $1',
      [params.clientId],
    );
    const mod = modRes.rows[0];
    if (!mod || !mod.redirect_uris.includes(params.redirectUri)) {
      throw new BadRequestException('Unknown client_id or invalid redirect_uri');
    }

    const user = await this.authService.getSessionUser(params.sid);
    if (!user) {
      const returnUrl = `${this.issuer()}/api/sso/authorize?${params.originalQuery}`;
      return `${this.frontendUrl()}/login?next=${encodeURIComponent(returnUrl)}`;
    }

    const { decision } = await this.policy.evaluateAccess(user.id, mod.slug);
    if (!decision.allowed) {
      await this.infra.recordAudit(user.id, 'SSO_DENIED', mod.slug, {
        source: decision.source,
        reason: decision.reason,
      });
      return `${this.frontendUrl()}/forbidden?module=${encodeURIComponent(
        mod.name,
      )}&reason=${encodeURIComponent(decision.reason)}`;
    }

    if (user.must_change_password) {
      const returnUrl = `${this.issuer()}/api/sso/authorize?${params.originalQuery}`;
      return `${this.frontendUrl()}/profile?forcePasswordChange=1&next=${encodeURIComponent(
        returnUrl,
      )}`;
    }

    const code = randomToken(24);
    const iamHandle = await this.authService.getSessionHandle(params.sid);
    const payload: AuthCodePayload = {
      userId: user.id,
      clientId: mod.slug,
      redirectUri: params.redirectUri,
      codeChallenge: params.codeChallenge,
      accessLevel: decision.accessLevel ?? 'read',
      iamHandle,
    };
    await this.infra.redis.set(
      `iam:code:${code}`,
      JSON.stringify(payload),
      'EX',
      60,
    );

    await this.infra.recordAudit(user.id, 'SSO_GRANTED', mod.slug, {
      source: decision.source,
      accessLevel: payload.accessLevel,
    });

    const target = new URL(params.redirectUri);
    target.searchParams.set('code', code);
    if (params.state) {
      target.searchParams.set('state', params.state);
    }
    return target.toString();
  }

  async exchangeToken(body: {
    grant_type?: string;
    code?: string;
    redirect_uri?: string;
    client_id?: string;
    code_verifier?: string;
  }) {
    if (body.grant_type !== 'authorization_code') {
      throw new BadRequestException('Unsupported grant_type');
    }
    if (!body.code || !body.redirect_uri || !body.client_id) {
      throw new BadRequestException(
        'code, redirect_uri, and client_id are required',
      );
    }

    const raw = await this.infra.redis.getdel(`iam:code:${body.code}`);
    if (!raw) {
      throw new UnauthorizedException('Invalid or expired authorization code');
    }

    const stored = JSON.parse(raw) as AuthCodePayload;
    if (
      stored.clientId !== body.client_id ||
      stored.redirectUri !== body.redirect_uri
    ) {
      throw new UnauthorizedException('client_id or redirect_uri mismatch');
    }

    if (
      !stored.codeChallenge ||
      !body.code_verifier ||
      !verifyS256Challenge(body.code_verifier, stored.codeChallenge)
    ) {
      throw new UnauthorizedException('Invalid PKCE code_verifier');
    }

    const user = await this.authService.loadUserById(stored.userId);
    if (!user || !user.is_active) {
      throw new UnauthorizedException('User inactive or not found');
    }

    const keyRes = await this.infra.pg.query<{
      kid: string;
      private_pem: string;
    }>('SELECT kid, private_pem FROM signing_keys ORDER BY created_at DESC LIMIT 1');
    const key = keyRes.rows[0];
    if (!key) {
      throw new Error('No signing key available');
    }

    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: this.issuer(),
      sub: user.id,
      aud: stored.clientId,
      email: user.email,
      npk: user.npk,
      plant: user.plant_code ?? null,
      company: user.company ?? null,
      name: user.name,
      department: user.department,
      division: user.division ?? null,
      section: user.section ?? null,
      sub_section: user.sub_section ?? null,
      position: user.position ?? null,
      hr_units: user.hr_units ?? [],
      roles: user.roles,
      module: stored.clientId,
      access_level: stored.accessLevel,
      iam_handle: stored.iamHandle ?? null,
      iat: now,
      exp: now + 3600,
    };

    const jwt = signRs256Jwt(claims, key.private_pem, key.kid);
    return {
      token_type: 'Bearer',
      expires_in: 3600,
      access_token: jwt,
      id_token: jwt,
    };
  }

  async userinfo(authHeader: string | undefined) {
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing Bearer token');
    }
    const token = authHeader.slice(7).trim();

    const kid = extractJwtKid(token);
    const keyRes = kid
      ? await this.infra.pg.query<{ public_jwk: JsonWebKey }>(
          'SELECT public_jwk FROM signing_keys WHERE kid = $1 LIMIT 1',
          [kid],
        )
      : await this.infra.pg.query<{ public_jwk: JsonWebKey }>(
          'SELECT public_jwk FROM signing_keys ORDER BY created_at DESC LIMIT 1',
        );
    const key = keyRes.rows[0];
    if (!key) {
      throw new UnauthorizedException('No verification key available');
    }

    const claims = verifyRs256Jwt<{ sub: string }>(token, key.public_jwk);
    if (!claims?.sub) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const user = await this.authService.loadUserById(claims.sub);
    if (!user || !user.is_active) {
      throw new UnauthorizedException('User inactive');
    }

    return claims;
  }

  async isSessionActive(
    sub: string | undefined,
    handle: string | undefined,
    clientId = 'qira',
  ): Promise<{ active: boolean; accessLevel?: string }> {
    if (!sub || !/^[0-9a-f-]{36}$/i.test(sub)) {
      return { active: false };
    }
    const active = await this.authService.isSsoSessionActive(
      sub,
      handle?.trim() || undefined,
    );
    if (!active) return { active: false };

    const { decision } = await this.policy.evaluateAccess(sub, clientId);
    if (!decision.allowed) return { active: false };

    return { active: true, accessLevel: decision.accessLevel ?? 'read' };
  }

  async evaluateUserPolicy(params: {
    userId?: string;
    npk?: string;
    email?: string;
    clientId?: string;
  }): Promise<{
    found: boolean;
    userId?: string;
    allowed?: boolean;
    accessLevel?: string | null;
    source?: string;
    reason?: string;
  }> {
    const clientId = (params.clientId ?? 'qira').trim() || 'qira';
    const userId = params.userId?.trim() ?? '';
    const email = params.email?.trim() ?? '';
    const npk = params.npk?.trim() ?? '';

    let matchedId: string | undefined;
    if (/^[0-9a-f-]{36}$/i.test(userId)) {
      const res = await this.infra.pg.query<{ id: string }>(
        'SELECT id FROM users WHERE id = $1 LIMIT 1',
        [userId],
      );
      matchedId = res.rows[0]?.id;
    } else if (email || npk) {
      const res = await this.infra.pg.query<{ id: string }>(
        `SELECT id FROM users
         WHERE ($1 <> '' AND LOWER(email) = LOWER($1))
            OR ($2 <> '' AND UPPER(npk) = UPPER($2))
         ORDER BY ($1 <> '' AND LOWER(email) = LOWER($1)) DESC
         LIMIT 1`,
        [email, npk],
      );
      matchedId = res.rows[0]?.id;
    }

    if (!matchedId) {
      return { found: false };
    }

    const { decision } = await this.policy.evaluateAccess(matchedId, clientId);
    return {
      found: true,
      userId: matchedId,
      allowed: decision.allowed,
      accessLevel: decision.accessLevel,
      source: decision.source,
      reason: decision.reason,
    };
  }
}

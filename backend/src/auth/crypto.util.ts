/// <reference path="../types/bcryptjs.d.ts" />
import {
  createHash,
  createPublicKey,
  generateKeyPairSync,
  JsonWebKey,
  randomBytes,
  scryptSync,
  sign,
  timingSafeEqual,
  verify,
} from 'node:crypto';
import * as bcrypt from 'bcryptjs';

export function isBcryptHash(stored: string): boolean {
  return (
    stored.startsWith('$2y$') ||
    stored.startsWith('$2a$') ||
    stored.startsWith('$2b$')
  );
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!password || !stored) return false;
  if (isBcryptHash(stored)) {
    // php/Laravel $2y$ uses the same algorithm as bcryptjs $2a$
    const normalized = stored.startsWith('$2y$')
      ? `$2a$${stored.slice(4)}`
      : stored;
    return bcrypt.compareSync(password, normalized);
  }
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (
    !salt ||
    !expectedHex ||
    expectedHex.length % 2 !== 0 ||
    !/^[0-9a-f]+$/i.test(expectedHex)
  ) {
    return false;
  }
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function generateRsaSigningKey(kid: string): {
  kid: string;
  publicJwk: JsonWebKey & { kid: string; use: string; alg: string };
  privatePem: string;
} {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const jwk = publicKey.export({ format: 'jwk' });
  const privatePem = privateKey.export({
    type: 'pkcs8',
    format: 'pem',
  }) as string;

  return {
    kid,
    publicJwk: { ...jwk, kid, use: 'sig', alg: 'RS256' },
    privatePem,
  };
}

export function signRs256Jwt(
  payload: Record<string, unknown>,
  privatePem: string,
  kid: string,
): string {
  const header = Buffer.from(
    JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }),
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = `${header}.${body}`;
  const sig = sign('RSA-SHA256', Buffer.from(signingInput), privatePem).toString(
    'base64url',
  );
  return `${signingInput}.${sig}`;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export function extractJwtKid(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0]) return null;
  try {
    const header = JSON.parse(
      Buffer.from(parts[0], 'base64url').toString('utf8'),
    ) as { kid?: unknown };
    return typeof header.kid === 'string' && header.kid.trim()
      ? header.kid.trim()
      : null;
  } catch {
    return null;
  }
}

export function verifyRs256Jwt<T extends Record<string, unknown>>(
  token: string,
  publicJwk: JsonWebKey,
): T | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  try {
    const header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf8'),
    ) as { alg?: unknown };
    if (header.alg !== 'RS256') return null;

    const publicKey = createPublicKey({ key: publicJwk, format: 'jwk' });
    const ok = verify(
      'RSA-SHA256',
      Buffer.from(`${headerB64}.${payloadB64}`),
      publicKey,
      Buffer.from(sigB64, 'base64url'),
    );
    if (!ok) return null;

    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as T & { exp?: number };
    if (
      typeof payload.exp === 'number' &&
      payload.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function verifyS256Challenge(
  verifier: string,
  challenge: string,
): boolean {
  const computed = createHash('sha256').update(verifier).digest('base64url');
  return constantTimeEqual(computed, challenge);
}

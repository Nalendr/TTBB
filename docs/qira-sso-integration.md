# Integrating Qira Application (`new_qira`) with Nal IAM SSO

This guide connects your **Qira** application (PostgreSQL + Drizzle schema from `new_qira`) to **Nal IAM** using **OIDC Authorization Code + PKCE (`S256`)** and **RS256 JWKS verification**.

---

## 1. How Ownership Splits Between Nal IAM & Qira

| Responsibility | Owner | Details |
| :--- | :--- | :--- |
| Login (Email or NPK), Rate Limit, Session Revocation | **Nal IAM** | Central login at `:3000/login` + Redis `iam_sid` |
| App Access Gate (RBAC + Custom `ALLOW`/`DENY` Rules) | **Nal IAM** | Enforced at `/api/sso/authorize` for `client_id=qira` |
| Business Foreign Keys (`TT_WARRANTY_REPORT`, `TM_APPROVAL_WORKFLOW`) | **Qira (`TM_USER`)** | Matched/JIT-provisioned by `NPK` or `EMAIL` |
| Action Permissions (`warranty.manage`, `inspection.save`, `*`) | **Qira (`TM_ROLE` & `TM_PERMISSION`)** | Kept local in Qira, synced/mapped on SSO login |

---

## 2. Qira Environment Variables

Add to your Qira `.env`:

```env
NAL_IAM_INTERNAL_URL=http://localhost:3001
NAL_IAM_PUBLIC_URL=http://localhost:3001
QIRA_SSO_CLIENT_ID=qira
QIRA_SSO_REDIRECT_URI=http://localhost:3002/api/auth/sso/callback
```

> If Qira runs inside Docker Compose on the same network as Nal IAM, set `NAL_IAM_INTERNAL_URL=http://backend:3001` (server-to-server token + JWKS calls) and keep `NAL_IAM_PUBLIC_URL=http://localhost:3001` (browser redirect).

---

## 3. Optional Qira Database Column (Recommended)

Run once on `new_qira` so `TM_USER` stores the immutable Nal IAM UUID (`sub`) alongside `NPK` and `EMAIL`:

```sql
ALTER TABLE public."TM_USER"
  ADD COLUMN IF NOT EXISTS "NAL_USER_ID" uuid;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tm_user_nal_user_id
  ON public."TM_USER" ("NAL_USER_ID")
  WHERE "NAL_USER_ID" IS NOT NULL;
```

---

## 4. Drop-in OIDC Helpers for Qira (Zero External Dependencies)

Uses Node's built-in `node:crypto` (works in Next.js Route Handlers, Express, or NestJS):

```ts
// src/lib/nal-sso.ts
import { createHash, createPublicKey, JsonWebKey, randomBytes, verify } from 'node:crypto';

export interface NalTokenClaims {
  sub: string;
  aud: string;
  email: string;
  npk: string | null;
  name: string;
  department: string;
  roles: string[];
  module: string;
  access_level: 'read' | 'write' | 'admin';
  exp: number;
}

export function createPkcePair() {
  const state = randomBytes(16).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { state, verifier, challenge };
}

export async function exchangeCodeForClaims(params: {
  code: string;
  verifier: string;
}): Promise<NalTokenClaims> {
  const internalUrl = process.env.NAL_IAM_INTERNAL_URL ?? 'http://localhost:3001';
  const clientId = process.env.QIRA_SSO_CLIENT_ID ?? 'qira';
  const redirectUri =
    process.env.QIRA_SSO_REDIRECT_URI ?? 'http://localhost:3002/api/auth/sso/callback';

  const tokRes = await fetch(`${internalUrl}/api/sso/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      code: params.code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: params.verifier,
    }),
  });
  if (!tokRes.ok) {
    throw new Error(`SSO token exchange failed (${tokRes.status})`);
  }
  const { id_token } = (await tokRes.json()) as { id_token: string };

  const jwksRes = await fetch(`${internalUrl}/api/sso/.well-known/jwks.json`);
  const { keys } = (await jwksRes.json()) as { keys: JsonWebKey[] };

  const [headerB64, payloadB64, sigB64] = id_token.split('.');
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
    kid?: string;
  };
  const jwk = keys.find((k: JsonWebKey & { kid?: string }) => k.kid === header.kid) ?? keys[0];
  if (!jwk) throw new Error('No JWKS key found');

  const valid = verify(
    'RSA-SHA256',
    Buffer.from(`${headerB64}.${payloadB64}`),
    createPublicKey({ key: jwk, format: 'jwk' }),
    Buffer.from(sigB64, 'base64url'),
  );
  if (!valid) throw new Error('Invalid RS256 signature');

  const claims = JSON.parse(
    Buffer.from(payloadB64, 'base64url').toString('utf8'),
  ) as NalTokenClaims;
  if (claims.exp < Math.floor(Date.now() / 1000)) {
    throw new Error('Token expired');
  }
  if (claims.aud !== clientId) {
    throw new Error('Token audience mismatch');
  }
  return claims;
}
```

---

## 5. Login & Callback Route Handlers in Qira

### `GET /api/auth/sso/login`
Stores `{ state, verifier }` in an `HttpOnly` cookie and redirects the browser to Nal IAM:

```ts
// Redirect target:
const authUrl = new URL(`${process.env.NAL_IAM_PUBLIC_URL}/api/sso/authorize`);
authUrl.searchParams.set('client_id', 'qira');
authUrl.searchParams.set('redirect_uri', process.env.QIRA_SSO_REDIRECT_URI!);
authUrl.searchParams.set('response_type', 'code');
authUrl.searchParams.set('state', state);
authUrl.searchParams.set('code_challenge', challenge);
authUrl.searchParams.set('code_challenge_method', 'S256');
```

### `GET /api/auth/sso/callback` (JIT Provisioning into `public."TM_USER"`)
Match priority: `NAL_USER_ID` → `NPK` → `EMAIL`. If no `TM_USER` exists yet, insert one and map `TM_ROLE`:

```ts
// Role mapping helper from Nal IAM claims -> Qira TM_ROLE."NAME"
function pickQiraRoleName(claims: NalTokenClaims): string {
  if (claims.access_level === 'admin' || claims.roles.includes('admin')) return 'admin';
  for (const r of ['quality', 'produksi', 'ppic', 'warehouse', 'supplier']) {
    if (claims.roles.includes(r)) return r;
  }
  return 'produksi';
}
```

SQL lookup/upsert pattern (works directly with `pg` or Drizzle `sql`):

```sql
-- 1. Try matching existing TM_USER by NAL_USER_ID, NPK, or EMAIL
SELECT "ID", "NPK", "NAME", "EMAIL", "ROLE_ID", "PLANT_ID", "IS_ACTIVE"
FROM public."TM_USER"
WHERE "NAL_USER_ID" = $1
   OR ($2::text IS NOT NULL AND UPPER("NPK") = UPPER($2))
   OR LOWER("EMAIL") = LOWER($3)
LIMIT 1;

-- 2. If found, bind NAL_USER_ID (preserve existing ROLE_ID & PLANT_ID!)
UPDATE public."TM_USER"
SET "NAL_USER_ID" = $2, "UPDATED_AT" = now()
WHERE "ID" = $1;

-- 3. If not found, JIT-create TM_USER using mapped TM_ROLE."ID"
INSERT INTO public."TM_USER" ("NPK", "NAME", "EMAIL", "ROLE_ID", "DEPARTMENT", "NAL_USER_ID", "IS_ACTIVE")
VALUES (
  COALESCE($1, LEFT($2, 12)),
  $3,
  $4,
  (SELECT "ID" FROM public."TM_ROLE" WHERE "NAME" = $5 LIMIT 1),
  $6,
  $7,
  true
)
RETURNING "ID", "NPK", "NAME", "ROLE_ID";
```

Then issue Qira's normal session cookie for that `TM_USER."ID"` — all existing `TM_PERMISSION` checks (`warranty.manage`, `inspection.save`, etc.) and `TM_APPROVAL_WORKFLOW` references continue working unchanged.

---

## 6. Seeded Qira Test Users in Nal IAM

| NPK | Email | Name | Nal Role | Access Level on `qira` | Password |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ADMIN` | `admin@nal.local` | Portal Admin | `admin` | `admin` | `Admin123!` |
| `000255` | `avixleonel@gmail.com` | Yopie Nugroho | `quality` | `write` | `User123!` |
| `000290` | `hemspylioneil@gmail.com` | Nana Mulyana | `quality` | `write` | `User123!` |
| `000001` | `000001@qira.nal.local` | Ade Putra | `produksi` | `read` | `User123!` |
| `000002` | `000002@qira.nal.local` | Satria | `produksi` | `read` | `User123!` |
| `000003` | `000003@qira.nal.local` | Dimas Wahyu S | `produksi` | `read` | `User123!` |
| `000004` | `000004@qira.nal.local` | Ridho | `produksi` | `read` | `User123!` |
| `000005` | `000005@qira.nal.local` | Kurnia | `produksi` | `read` | `User123!` |

> Note: In Nal IAM, **Directory Launch** currently uses `redirect_uris[0]` (`http://localhost:3000/demo/qira/callback`) so you can test `qira` SSO immediately. Once your Qira server on `:3002` implements `/api/auth/sso/callback`, reorder `redirect_uris` in `Admin Console → SSO Applications` (or set `QIRA_REDIRECT_URI=http://localhost:3002/api/auth/sso/callback` in `.env`) so **Launch App** opens Qira directly!

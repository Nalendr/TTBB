# Nal IAM — Local Deployment & Module Integration Guide

## 1. Architecture Overview

| Service | Tech | Default Port | Purpose |
| :--- | :--- | :--- | :--- |
| `postgres` | PostgreSQL 17 (`postgres:17-alpine`) | `5432` | Users, org hierarchy, roles, modules, RBAC/rules, signing keys, audit logs |
| `redis` | Redis 7 (`redis:7-alpine`) | `6379` | Sessions (`iam:sess:*`), auth codes (`iam:code:*`, 60s TTL), login rate limits |
| `backend` | NestJS 11 (Node 22, `/api` prefix) | `3001` | Auth, Admin API, Policy Engine, OIDC/SSO Provider (`/api/sso`) |
| `frontend` | Next.js 15 (App Router) | `3000` | Login, Portal Launcher, Profile, Admin Console, Demo OIDC Client |

---

## 2. Deploy on Another Local Computer

### What Data Does the New Computer Need?
- **Only the IAM PostgreSQL database (`nal`)** is required.
- On startup (or via `npm run migrate`), migrations create all tables and `InfraService` automatically seeds:
  - RSA-2048 signing key (`nal-key-1`)
  - Default roles (`admin`, `employee`, `viewer`, `quality`, `produksi`)
  - Default users (`admin@nal.local` / `Admin123!`, `alice@nal.local` / `User123!`) and Qira directory users
  - Demo modules (`demo-analytics`, `demo-billing`, `qira`)
- **HR SQL dump (`npm run sync:hr`) is optional.** Only run it if you want to import real company HR employee/org records from a MySQL dump. Alternatively, you can copy an existing `nal` Postgres database using `pg_dump` / `pg_restore`.

---

### Option A: Docker Compose (Recommended)

1. **Prerequisites:** Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and Git.
2. **Clone the repository:**
   ```bash
   git clone https://github.com/Nalendr/TTBB.git
   cd TTBB
   ```
3. **Start all services (dev mode):**
   ```bash
   docker compose up -d --build
   ```
   - `compose.yaml` starts `postgres`, `redis`, `backend` (`npm run start:dev`), and `frontend` (`npm run dev`).
   - Backend automatically runs `backend/migrations/*.sql` on boot.
4. **Verify:**
   - Frontend Portal: `http://localhost:3000`
   - OIDC Discovery: `http://localhost:3001/api/sso/.well-known/openid-configuration`

---

### Option B: Manual Local Run (Without Docker)

1. **Prerequisites:**
   - Node.js 22+
   - PostgreSQL 17 (with database `nal` created)
   - Redis 7 running on `localhost:6379`
2. **Install & Migrate Backend:**
   ```bash
   cd backend
   npm install
   npm run migrate
   npm run start:dev
   ```
3. **Install & Start Frontend:**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

---

### Environment Variables & LAN IP Overrides

If another device on your LAN accesses this IAM machine (for example, IAM host IP is `192.168.1.50`), replace `localhost` in the URLs below:

| Variable | Service | Default (`localhost`) | LAN Example (`192.168.1.50`) |
| :--- | :--- | :--- | :--- |
| `PORT` | `backend` | `3001` | `3001` |
| `DATABASE_URL` | `backend` | `postgresql://postgres:postgres@localhost:5432/nal` | `postgresql://postgres:postgres@postgres:5432/nal` (Docker) |
| `REDIS_URL` | `backend` | `redis://localhost:6379` | `redis://redis:6379` (Docker) |
| `FRONTEND_URL` | `backend` | `http://localhost:3000` | `http://192.168.1.50:3000` |
| `SSO_ISSUER` | `backend` | `http://localhost:3001` | `http://192.168.1.50:3001` |
| `NEXT_PUBLIC_API_URL` | `frontend` | `http://localhost:3001` | `http://192.168.1.50:3001` |
| `QIRA_BASE_URL` | `backend` | `http://localhost:3002` | `http://192.168.1.50:3002` |
| `QIRA_REDIRECT_URI` | `backend` | `${QIRA_BASE_URL}/api/auth/sso/callback` | `http://192.168.1.50:3002/api/auth/sso/callback` |

> **CORS & Redirects:** `FRONTEND_URL` controls both CORS `origin` (`backend/src/main.ts`) and `/login` / `/forbidden` / `/profile` redirects (`backend/src/sso/sso.service.ts`). Make sure `FRONTEND_URL` and `SSO_ISSUER` match the exact host/port the browser uses.

---

### Database Migrations & Optional HR Sync

- **Run pending migrations manually:**
  ```bash
  cd backend
  npm run migrate
  ```
  Applied migration filenames are recorded in the `schema_migrations` table.
- **Optional — Sync HR MySQL dump into Postgres:**
  ```bash
  cd backend
  npm run sync:hr -- "C:\path\to\hr.sql"
  ```
  Pass `--keep-demos` to keep seeded demo users active during sync.
- **Optional — Transfer existing Postgres DB to another laptop:**
  ```bash
  # Source machine
  pg_dump -U postgres -d nal -Fc -f nal_backup.dump

  # Target machine
  pg_restore -U postgres -d nal --clean --if-exists nal_backup.dump
  ```

---

## 3. Integrate Another Module / Website with Nal IAM

Nal IAM acts as an **OIDC / OAuth 2.0 Identity Provider** using **Authorization Code + PKCE (`S256`)** and **RS256** signed JWTs.

### Step 1: Register the Module in IAM

1. Log in to `http://localhost:3000/admin` as `admin@nal.local` (`Admin123!`).
2. Go to **Modules** and create a new module (or call `POST /api/admin/modules`):
   - **Slug (`client_id`)**: e.g. `my-app` (lowercase identifier used as `client_id` and JWT `aud`/`module`).
   - **Name**: e.g. `My Internal App`.
   - **Base URL**: e.g. `http://localhost:4000` (where the IAM Portal launcher sends users).
   - **Redirect URIs**: exact callback URL(s), e.g. `http://localhost:4000/api/auth/sso/callback`.
3. Grant access in **Roles & RBAC** (assign `read`, `write`, or `admin` for roles on `my-app`) or per-user overrides (`user_module_rules`).
4. Click the module's **OIDC** button in Admin to open `OidcDrawer` and copy its endpoints.

---

### Step 2: OIDC Endpoints Reference (`/api/sso`)

Base URL: `http://localhost:3001/api/sso` (or `${SSO_ISSUER}/api/sso`).

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/.well-known/openid-configuration` | `GET` | OIDC discovery metadata |
| `/.well-known/jwks.json` | `GET` | Public RSA keys (JWKS) to verify JWT signatures |
| `/authorize` | `GET` | Starts login/consent check, redirects to `redirect_uri?code=...&state=...` |
| `/token` | `POST` | Exchanges `code` + `code_verifier` for `access_token` & `id_token` (1h TTL) |
| `/userinfo` | `GET` | Returns user claims for `Authorization: Bearer <access_token>` |
| `/session-active` | `GET` | Checks if IAM session is still active (`?sub=...&handle=...&client_id=...`) |
| `/user-policy` | `GET` | Evaluates current access policy (`?user_id=...` or `npk=...` or `email=...` + `&client_id=...`) |

---

### Step 3: Implement the Login Flow in Your Website

#### A. Redirect User to `/api/sso/authorize`
Generate a random `state` and PKCE pair (`code_verifier` -> `code_challenge = BASE64URL(SHA256(code_verifier))`), store `state` and `code_verifier` in a short-lived `HttpOnly` cookie or session, and redirect:

```ts
// Example: building the authorization URL (Node / Next.js / Express)
import crypto from 'node:crypto';

function base64Url(buf: Buffer): string {
  return buf.toString('base64url');
}

export function buildAuthorizeUrl(iamBaseUrl: string, clientId: string, redirectUri: string) {
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(
    crypto.createHash('sha256').update(codeVerifier).digest(),
  );
  const state = base64Url(crypto.randomBytes(16));

  const url = new URL(`${iamBaseUrl}/api/sso/authorize`);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');

  return { authorizeUrl: url.toString(), state, codeVerifier };
}
```

#### B. Handle Callback & Exchange Code at `/api/sso/token`
In your callback route (`redirect_uri`):
1. Verify `state` matches what you stored.
2. `POST` to `${IAM_BACKEND_URL}/api/sso/token` with JSON body:
   ```ts
   const tokenRes = await fetch(`${process.env.IAM_BACKEND_URL}/api/sso/token`, {
     method: 'POST',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify({
       grant_type: 'authorization_code',
       code,
       redirect_uri: process.env.IAM_REDIRECT_URI,
       client_id: 'my-app',
       code_verifier: storedCodeVerifier,
     }),
   });
   const { access_token, id_token } = await tokenRes.json();
   ```
3. Verify the RS256 JWT signature against `${IAM_BACKEND_URL}/api/sso/.well-known/jwks.json` (for example with `jose`'s `createRemoteJWKSet` + `jwtVerify`), checking `iss` (`SSO_ISSUER`) and `aud` (`my-app`).

---

### Step 4: JWT Claims Returned by Nal IAM

Both `id_token` and `access_token` (1 hour expiry) contain:

```json
{
  "iss": "http://localhost:3001",
  "sub": "uuid-of-user",
  "aud": "my-app",
  "email": "user@company.com",
  "npk": "000255",
  "plant": "UNIT",
  "company": "PT ...",
  "name": "User Name",
  "department": "Quality Assurance",
  "division": "...",
  "section": "...",
  "sub_section": "...",
  "position": "...",
  "hr_units": [],
  "roles": ["quality"],
  "module": "my-app",
  "access_level": "write",
  "iam_handle": "session-handle",
  "iat": 1700000000,
  "exp": 1700003600
}
```

Use `access_level` (`"read" | "write" | "admin"`) and `roles` in your app's authorization middleware.

---

### Step 5: Optional Session Sync & Policy Re-check

To enforce immediate logout or permission revocation from IAM before the 1-hour JWT expires:
- **Check active session:**
  `GET /api/sso/session-active?sub=<sub>&handle=<iam_handle>&client_id=my-app`
- **Check live access policy:**
  `GET /api/sso/user-policy?user_id=<sub>&client_id=my-app` (also accepts `npk` or `email`).

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export function getApiUrl(): string {
  if (typeof window !== "undefined") {
    try {
      const configured = new URL(API_URL);
      const isLoopbackConfigured =
        configured.hostname === "localhost" ||
        configured.hostname === "127.0.0.1";
      const isLoopbackBrowser =
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1";
      if (isLoopbackConfigured && isLoopbackBrowser) {
        configured.hostname = window.location.hostname;
        return configured.origin;
      }
    } catch {
      // fall back to configured API_URL
    }
  }
  return API_URL;
}

export type AccessLevel = "read" | "write" | "admin";

export interface AccessDecision {
  allowed: boolean;
  accessLevel: AccessLevel | null;
  source: "CUSTOM_ALLOW" | "CUSTOM_DENY" | "RBAC" | "INACTIVE" | "NO_PERMISSION";
  reason: string;
}

export interface UserModule {
  id: string;
  slug: string;
  name: string;
  description: string;
  base_url: string;
  redirect_uris: string[];
  is_active: boolean;
  decision: AccessDecision;
}

export interface AuthUser {
  id: string;
  email: string;
  npk: string | null;
  plant_code?: string | null;
  company?: string | null;
  position?: string | null;
  division?: string | null;
  section?: string | null;
  sub_section?: string | null;
  must_change_password?: boolean;
  is_synthetic_email?: boolean;
  name: string;
  department: string;
  is_active: boolean;
  roles: string[];
}

export interface MeResponse {
  user: AuthUser;
  modules: UserModule[];
}

let memoryMe: MeResponse | null = null;

export function getCachedMe(): MeResponse | null {
  return memoryMe;
}

export function setCachedMe(data: MeResponse): void {
  memoryMe = data;
}

export function clearCachedMe(): void {
  memoryMe = null;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${getApiUrl()}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(body.message || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

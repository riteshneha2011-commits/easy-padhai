import crypto from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const PRIVATE_BUCKET = "app-private-config";
const CONFIG_PATH = "family-access-config.json";
const CONFIG_CACHE_TTL_MS = 15_000;
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // 180 days
export const FAMILY_COOKIE_NAME = "ep_family_session";

export type FamilyAccessConfig = {
  privateClasses: number[];
  tokenHash: string | null;
  tokenCreatedAt: string | null;
  tokenExpiresAt: string | null;
  revokedAt: string | null;
  sessionVersion: number;
  sessionSecret: string;
};

const DEFAULT_CONFIG: FamilyAccessConfig = {
  privateClasses: [5],
  tokenHash: null,
  tokenCreatedAt: null,
  tokenExpiresAt: null,
  revokedAt: null,
  sessionVersion: 1,
  sessionSecret: "",
};

let cachedConfig: { data: FamilyAccessConfig; expiresAt: number } | null = null;

// Basic per-IP rate limiting for token validation attempts (in-memory per runtime instance)
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 10;
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || entry.resetAt <= now) return true;
  return entry.count < RATE_LIMIT_MAX_ATTEMPTS;
}

function recordFailedAttempt(ip: string) {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    failedAttempts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function invalidateVisibilityCache() {
  cachedConfig = null;
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

function deriveSigningSecret(cfg: FamilyAccessConfig): string {
  if (cfg.sessionSecret) return cfg.sessionSecret;
  const fallback = process.env.SUPABASE_SERVICE_ROLE_KEY || "ep-family-fallback";
  return sha256Hex(`ep-family-session:${fallback}`);
}

export async function getFamilyConfig(forceRefresh = false): Promise<FamilyAccessConfig> {
  const now = Date.now();
  if (!forceRefresh && cachedConfig && cachedConfig.expiresAt > now) {
    return cachedConfig.data;
  }

  try {
    const { data, error } = await supabaseAdmin.storage
      .from(PRIVATE_BUCKET)
      .download(CONFIG_PATH);

    if (error || !data) {
      cachedConfig = { data: { ...DEFAULT_CONFIG }, expiresAt: now + CONFIG_CACHE_TTL_MS };
      return cachedConfig.data;
    }

    const text = await data.text();
    const parsed = JSON.parse(text) as Partial<FamilyAccessConfig>;
    const normalized: FamilyAccessConfig = {
      privateClasses: Array.isArray(parsed.privateClasses)
        ? parsed.privateClasses.map(Number).filter((n) => Number.isInteger(n) && n > 0)
        : [5],
      tokenHash: typeof parsed.tokenHash === "string" ? parsed.tokenHash : null,
      tokenCreatedAt: typeof parsed.tokenCreatedAt === "string" ? parsed.tokenCreatedAt : null,
      tokenExpiresAt: typeof parsed.tokenExpiresAt === "string" ? parsed.tokenExpiresAt : null,
      revokedAt: typeof parsed.revokedAt === "string" ? parsed.revokedAt : null,
      sessionVersion: typeof parsed.sessionVersion === "number" ? parsed.sessionVersion : 1,
      sessionSecret: typeof parsed.sessionSecret === "string" ? parsed.sessionSecret : "",
    };
    cachedConfig = { data: normalized, expiresAt: now + CONFIG_CACHE_TTL_MS };
    return normalized;
  } catch (err) {
    console.error("[visibility.server] Failed to read config:", err);
    return { ...DEFAULT_CONFIG };
  }
}

async function saveFamilyConfig(cfg: FamilyAccessConfig): Promise<void> {
  const body = new Blob([JSON.stringify(cfg)], { type: "application/json" });
  const { error } = await supabaseAdmin.storage
    .from(PRIVATE_BUCKET)
    .upload(CONFIG_PATH, body, {
      upsert: true,
      contentType: "application/json",
    });

  if (error) {
    throw new Error(`Failed to persist visibility config: ${error.message}`);
  }
  cachedConfig = { data: cfg, expiresAt: Date.now() + CONFIG_CACHE_TTL_MS };
}

export async function getPrivateClasses(): Promise<Set<number>> {
  const cfg = await getFamilyConfig();
  return new Set(cfg.privateClasses);
}

export async function setClassVisibility(classLevel: number, visibility: "public" | "private") {
  const norm = Math.round(Number(classLevel));
  if (!Number.isInteger(norm) || norm <= 0) throw new Error("Invalid class level");

  const cfg = await getFamilyConfig(true);
  const set = new Set(cfg.privateClasses);
  if (visibility === "private") {
    set.add(norm);
  } else {
    set.delete(norm);
  }

  const next: FamilyAccessConfig = {
    ...cfg,
    privateClasses: Array.from(set).sort((a, b) => a - b),
  };
  await saveFamilyConfig(next);
  return { privateClasses: next.privateClasses };
}

export async function getAdminFamilyStatus() {
  const cfg = await getFamilyConfig(true);
  const isExpired = Boolean(cfg.tokenExpiresAt && Date.now() > Date.parse(cfg.tokenExpiresAt));
  const hasActiveLink = Boolean(cfg.tokenHash && !cfg.revokedAt && !isExpired);
  return {
    privateClasses: cfg.privateClasses,
    hasActiveLink,
    tokenCreatedAt: cfg.tokenCreatedAt,
    tokenExpiresAt: cfg.tokenExpiresAt,
    revokedAt: cfg.revokedAt,
    sessionVersion: cfg.sessionVersion,
  };
}

/** Generates a brand-new unguessable token, stores ONLY its SHA-256 hash, and returns the raw token ONCE. */
export async function rotateFamilyToken() {
  const cfg = await getFamilyConfig(true);
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000);

  const next: FamilyAccessConfig = {
    ...cfg,
    tokenHash: sha256Hex(rawToken),
    tokenCreatedAt: now.toISOString(),
    tokenExpiresAt: expiresAt.toISOString(),
    revokedAt: null,
    sessionVersion: (cfg.sessionVersion || 0) + 1,
    sessionSecret: cfg.sessionSecret || crypto.randomBytes(32).toString("hex"),
  };

  await saveFamilyConfig(next);
  return {
    token: rawToken,
    tokenCreatedAt: next.tokenCreatedAt,
    tokenExpiresAt: next.tokenExpiresAt,
    sessionVersion: next.sessionVersion,
  };
}

export async function revokeFamilyToken() {
  const cfg = await getFamilyConfig(true);
  const next: FamilyAccessConfig = {
    ...cfg,
    tokenHash: null,
    revokedAt: new Date().toISOString(),
    sessionVersion: (cfg.sessionVersion || 0) + 1,
  };
  await saveFamilyConfig(next);
  return { ok: true, revokedAt: next.revokedAt };
}

function signSession(version: number, expSec: number, secret: string): string {
  const payload = `${version}.${expSec}`;
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export async function validateFamilyTokenAndCreateCookie(
  rawToken: string,
  clientIp: string,
): Promise<{ ok: true; cookieValue: string; maxAge: number } | { ok: false; rateLimited?: boolean }> {
  if (!checkRateLimit(clientIp)) {
    return { ok: false, rateLimited: true };
  }
  if (!rawToken || rawToken.length < 24 || rawToken.length > 128) {
    recordFailedAttempt(clientIp);
    return { ok: false };
  }

  const cfg = await getFamilyConfig(true);
  if (!cfg.tokenHash || cfg.revokedAt) {
    recordFailedAttempt(clientIp);
    return { ok: false };
  }
  if (cfg.tokenExpiresAt && Date.now() > Date.parse(cfg.tokenExpiresAt)) {
    recordFailedAttempt(clientIp);
    return { ok: false };
  }

  const incomingHash = sha256Hex(rawToken);
  if (!timingSafeHexEqual(incomingHash, cfg.tokenHash)) {
    recordFailedAttempt(clientIp);
    return { ok: false };
  }

  const expSec = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  const secret = deriveSigningSecret(cfg);
  return {
    ok: true,
    cookieValue: signSession(cfg.sessionVersion, expSec, secret),
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export function parseCookie(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export async function verifyFamilySessionCookie(cookieHeader: string | null | undefined): Promise<boolean> {
  const token = parseCookie(cookieHeader, FAMILY_COOKIE_NAME);
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [verStr, expStr, sig] = parts;
  const ver = Number(verStr);
  const expSec = Number(expStr);
  if (!Number.isInteger(ver) || !Number.isInteger(expSec)) return false;
  if (expSec <= Math.floor(Date.now() / 1000)) return false;

  const cfg = await getFamilyConfig();
  if (!cfg.tokenHash || cfg.revokedAt) return false;
  if (cfg.sessionVersion !== ver) return false;

  const secret = deriveSigningSecret(cfg);
  const expectedSig = crypto.createHmac("sha256", secret).update(`${ver}.${expSec}`).digest("hex");
  return timingSafeHexEqual(sig, expectedSig);
}

export function buildFamilySetCookie(cookieValue: string, maxAge: number, isHttps: boolean): string {
  const flags = [
    `${FAMILY_COOKIE_NAME}=${encodeURIComponent(cookieValue)}`,
    "Path=/",
    `Max-Age=${maxAge}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (isHttps) flags.push("Secure");
  return flags.join("; ");
}

export function buildFamilyClearCookie(isHttps: boolean): string {
  const flags = [`${FAMILY_COOKIE_NAME}=`, "Path=/", "Max-Age=0", "HttpOnly", "SameSite=Lax"];
  if (isHttps) flags.push("Secure");
  return flags.join("; ");
}

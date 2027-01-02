/**
 * Privacy-safe GA4 analytics wrapper (env-gated, zero PII).
 *
 * Configuration:
 *   VITE_GA_MEASUREMENT_ID=G-XXXXXXXXXX
 * (Never hardcode a Measurement ID in source.)
 *
 * Privacy guards (students are minors — non-negotiable):
 * - NEVER loads or fires on /family or any /family/* route.
 * - allow_google_signals: false
 * - allow_ad_personalization_signals: false
 * - Strict event parameter allowlist (no names, emails, user IDs, free text).
 */

export type AnalyticsEventName =
  | "sample_play"
  | "sample_mcq_answer"
  | "signup_start"
  | "signup_complete"
  | "first_lesson_play"
  | "quiz_start"
  | "quiz_complete"
  | "share_click"
  | "referral_click"
  | "practice_portal_click";

export type AllowedAnalyticsParams = {
  class_level?: number;
  subject?: string;
  chapter_slug?: string;
  lesson_kind?: string;
  quiz_score_percent?: number;
  share_channel?: string;
  correct?: boolean;
  source?: string;
};

const ALLOWED_PARAM_KEYS = new Set<keyof AllowedAnalyticsParams>([
  "class_level",
  "subject",
  "chapter_slug",
  "lesson_kind",
  "quiz_score_percent",
  "share_channel",
  "correct",
  "source",
]);

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function isPrivateAnalyticsPath(pathname: string): boolean {
  const norm = (pathname || "").toLowerCase();
  return norm === "/family" || norm.startsWith("/family/");
}

export function getAnalyticsMeasurementId(): string | null {
  if (typeof import.meta !== "undefined" && import.meta.env) {
    const id =
      (import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined) ||
      (import.meta.env.NEXT_PUBLIC_GA_MEASUREMENT_ID as string | undefined);
    if (id && /^G-[A-Z0-9]+$/i.test(id.trim())) {
      return id.trim();
    }
  }
  return null;
}

function sanitizeParams(
  params?: AllowedAnalyticsParams,
): Record<string, string | number | boolean> {
  if (!params) return {};
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(params)) {
    if (!ALLOWED_PARAM_KEYS.has(key as keyof AllowedAnalyticsParams)) continue;
    if (value === undefined || value === null) continue;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      clean[key] = value;
    }
  }
  return clean;
}

let initialized = false;

export function initAnalytics(pathname?: string): boolean {
  if (typeof window === "undefined") return false;
  const currentPath = pathname ?? window.location.pathname;
  if (isPrivateAnalyticsPath(currentPath)) return false;
  if (initialized) return true;

  const id = getAnalyticsMeasurementId();
  if (!id) return false;

  initialized = true;
  window.dataLayer = window.dataLayer || [];
  // MUST push the real `arguments` object (not a rest array `...args`):
  // Google's gtag.js ignores plain Array entries and silently drops all hits.
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer?.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", id, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);
  return true;
}

export function trackPageView(pathname: string): void {
  if (typeof window === "undefined") return;
  if (isPrivateAnalyticsPath(pathname)) return;
  const id = getAnalyticsMeasurementId();
  if (!id) return;
  if (!initialized && !initAnalytics(pathname)) return;
  if (typeof window.gtag === "function") {
    window.gtag("event", "page_view", {
      page_path: pathname,
      page_location: `${window.location.origin}${pathname}`,
    });
  }
}

export function trackEvent(
  name: AnalyticsEventName,
  params?: AllowedAnalyticsParams,
): void {
  if (typeof window === "undefined") return;
  if (isPrivateAnalyticsPath(window.location.pathname)) return;
  if (!getAnalyticsMeasurementId()) return;
  if (!initialized && !initAnalytics(window.location.pathname)) return;
  if (typeof window.gtag === "function") {
    window.gtag("event", name, sanitizeParams(params));
  }
}

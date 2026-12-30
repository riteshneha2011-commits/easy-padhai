/**
 * Analytics readiness wrapper (GA4 behind env variable).
 * Does NOT load any script or emit network calls unless a real measurement ID is configured.
 *
 * Configure in Vercel / .env:
 *   VITE_GA_MEASUREMENT_ID=G-XXXXXXXXXX
 * (also checks NEXT_PUBLIC_GA_MEASUREMENT_ID when injected at build time).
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
  | "referral_click";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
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

let initialized = false;

export function initAnalytics(): boolean {
  if (typeof window === "undefined" || initialized) return initialized;
  const id = getAnalyticsMeasurementId();
  if (!id) return false;

  initialized = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag("js", new Date());
  window.gtag("config", id, { send_page_view: true });

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);
  return true;
}

export function trackEvent(
  name: AnalyticsEventName,
  params?: Record<string, string | number | boolean | undefined>,
): void {
  if (typeof window === "undefined" || !getAnalyticsMeasurementId()) return;
  if (typeof window.gtag === "function") {
    window.gtag("event", name, params ?? {});
  }
}

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { AuthProvider } from "@/hooks/use-auth";
import { ThemeProvider } from "@/hooks/use-theme";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { OnboardingGate } from "@/components/onboarding-gate";
import { AudioProvider } from "@/hooks/use-audio-player";
import { MiniPlayer } from "@/components/mini-player";
import { useRealtimeContentSync } from "@/hooks/use-realtime-content";
import { Toaster } from "@/components/ui/sonner";
import { InstallPwaBanner } from "@/components/install-pwa-button";
import { REF_STORAGE_KEY } from "@/lib/credits";
import { initAnalytics, isPrivateAnalyticsPath, trackPageView } from "@/lib/analytics";


function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();

  const isChunkError =
    typeof error?.message === "string" &&
    (error.message.includes("Failed to fetch dynamically imported module") ||
      error.message.includes("Importing a module script failed") ||
      error.message.includes("dynamically imported"));

  useEffect(() => {
    if (isChunkError && typeof window !== "undefined") {
      const lastReload = sessionStorage.getItem("chunk_reload_ts");
      const now = Date.now();
      if (!lastReload || now - parseInt(lastReload, 10) > 10000) {
        sessionStorage.setItem("chunk_reload_ts", now.toString());
        window.location.reload();
        return;
      }
    }
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error, isChunkError]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {isChunkError ? "New update available" : "This page didn't load"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {isChunkError
            ? "A newer version of Easy Padhai has been deployed. Tap below to refresh and load the latest updates."
            : error.message}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              if (isChunkError && typeof window !== "undefined") {
                window.location.reload();
              } else {
                router.invalidate();
                reset();
              }
            }}
            className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {isChunkError ? "Update now" : "Try again"}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-full border border-input bg-background px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-accent/10"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Easy Padhai — Class 9–12 audio-first learning in simple Hinglish" },
      {
        name: "description",
        content:
          "Listen, watch, revise and practice for Class 9–12 in simple Hinglish. Guided by Ritesh Sir (IIT Bombay, 2004 · 22 yrs teaching experience). Free online learning.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://ep.studytube.co.in/og-easy-padhai.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://ep.studytube.co.in/og-easy-padhai.png" },
      { name: "theme-color", content: "#ea580c" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.json" },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RealtimeSyncBridge() {
  useRealtimeContentSync();
  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isFamilyRoute = pathname === "/family" || pathname.startsWith("/family/");

  useEffect(() => {
    if (typeof window !== "undefined") {
      // 1. Capture referral code from URL search param if present (?ref=... or ?referral=...)
      try {
        const params = new URLSearchParams(window.location.search);
        const refParam = params.get("ref") || params.get("referral");
        if (refParam) {
          window.localStorage.setItem(REF_STORAGE_KEY, refParam.trim().toUpperCase());
        }
      } catch {
        /* storage disabled */
      }

      // 2. Register Service Worker & surface safe non-blocking update banner on new deploy
      if ("serviceWorker" in navigator) {
        let updateToastShown = false;
        const promptUpdate = () => {
          if (updateToastShown) return;
          updateToastShown = true;
          import("sonner").then(({ toast }) => {
            toast.info("Update available", {
              description: "A newer version of Easy Padhai is ready. Tap to refresh when convenient.",
              duration: 15000,
              action: {
                label: "Refresh",
                onClick: () => window.location.reload(),
              },
            });
          }).catch(() => {});
        };

        navigator.serviceWorker.addEventListener("message", (event) => {
          if (event.data?.type === "SW_UPDATED") {
            promptUpdate();
          }
        });

        navigator.serviceWorker
          .register("/sw.js")
          .then((reg) => {
            reg.update().catch(() => {});
            reg.addEventListener("updatefound", () => {
              const installing = reg.installing;
              if (!installing) return;
              installing.addEventListener("statechange", () => {
                if (installing.state === "installed" && navigator.serviceWorker.controller) {
                  promptUpdate();
                }
              });
            });
          })
          .catch((err) => {
            console.warn("ServiceWorker registration failed:", err);
          });

        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") {
            navigator.serviceWorker.getRegistration().then((reg) => reg?.update().catch(() => {}));
          }
        });

        // Periodic background SW update check every 30 min so long-running PWAs pick up deploys
        setInterval(() => {
          navigator.serviceWorker.getRegistration().then((reg) => reg?.update().catch(() => {}));
        }, 30 * 60 * 1000);
      }
    }
  }, []);


  // Track GA4 page_view strictly on public routes (never on /family or /family/*)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isPrivateAnalyticsPath(pathname)) return;
    initAnalytics(pathname);
    trackPageView(pathname);
  }, [pathname]);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
      <AuthProvider>
        <AudioProvider>
          <RealtimeSyncBridge />
          <div className="flex min-h-screen flex-col w-full max-w-[100vw] overflow-x-hidden">
            {!isFamilyRoute && <OnboardingGate />}
            {!isFamilyRoute && <SiteHeader />}
            {!isFamilyRoute && <InstallPwaBanner />}
            <main className="flex-1 pb-32 md:pb-20 w-full max-w-full min-w-0 overflow-x-hidden">
              {/* Required: nested routes render here. */}
              <Outlet />
            </main>
            {!isFamilyRoute && <MiniPlayer />}
            {!isFamilyRoute && <SiteFooter />}
          </div>
          <Toaster position="top-center" richColors />
        </AudioProvider>
      </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>

  );
}

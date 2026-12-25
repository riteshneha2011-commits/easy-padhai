import { useEffect, useRef, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useActiveClass } from "@/hooks/use-active-class";
import { useAuth } from "@/hooks/use-auth";
import { getCatalogVersion } from "@/lib/content.functions";

const VERSION_CHECK_INTERVAL_MS = 60_000;

/**
 * Global Realtime Content, Version & Notification Sync Hook.
 * Automatically synchronizes student clients when:
 * 1. User logs in or logs out (invalidates guest/stale catalog cache immediately).
 * 2. User returns to the app/tab (focus / visibilitychange).
 * 3. Lightweight 60s catalog version check detects newly published/updated content.
 * 4. Supabase Realtime WebSocket receives DB changes on lessons, chapters, subjects, tests, or notifications.
 */
export function useRealtimeContentSync() {
  const qc = useQueryClient();
  const router = useRouter();
  const { activeClass } = useActiveClass();
  const { user } = useAuth();
  const lastSyncRef = useRef<number>(Date.now());
  const lastVersionRef = useRef<string | null>(null);
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  const invalidateCatalogQueries = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["catalog"] });
    void qc.invalidateQueries({ queryKey: ["catalog-stats"] });
    void qc.invalidateQueries({ queryKey: ["chapter"] });
    void qc.invalidateQueries({ queryKey: ["learn"] });
    // Re-run active TanStack Router loader (e.g. open /learn/$slug chapter page uses Route.useLoaderData)
    void router.invalidate();
  }, [qc, router]);

  // 1. Initial Mount Sync
  useEffect(() => {
    if (typeof window === "undefined") return;
    void qc.invalidateQueries({ queryKey: ["catalog"] });
    void qc.invalidateQueries({ queryKey: ["catalog-stats"] });
    void qc.invalidateQueries({ queryKey: ["my-notifications"] });
  }, [qc]);

  // 2. Auth Change Sync (login / logout immediately invalidates guest cache)
  useEffect(() => {
    const currentId = user?.id ?? null;
    if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== currentId) {
      lastSyncRef.current = Date.now();
      invalidateCatalogQueries();
      void qc.invalidateQueries({ queryKey: ["my-notifications"] });
    }
    prevUserIdRef.current = currentId;
  }, [user?.id, qc, invalidateCatalogQueries]);

  // 3. Lightweight Catalog Version Check (on mount, focus, and every 60s when visible)
  useEffect(() => {
    if (typeof window === "undefined") return;
    let alive = true;

    const checkVersion = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await getCatalogVersion();
        if (!alive || !res?.version) return;
        if (lastVersionRef.current && lastVersionRef.current !== res.version) {
          lastVersionRef.current = res.version;
          lastSyncRef.current = Date.now();
          invalidateCatalogQueries();
          toast.info("New content available — curriculum updated", {
            duration: 4000,
          });
        } else {
          lastVersionRef.current = res.version;
        }
      } catch {
        // Silent retry on next interval / focus
      }
    };

    void checkVersion();
    const interval = setInterval(() => {
      void checkVersion();
    }, VERSION_CHECK_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        const now = Date.now();
        if (now - lastSyncRef.current > 10_000) {
          lastSyncRef.current = now;
          void checkVersion();
          invalidateCatalogQueries();
          void qc.invalidateQueries({ queryKey: ["my-notifications"] });
        }
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      alive = false;
      clearInterval(interval);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [qc, invalidateCatalogQueries]);

  // 4. Supabase Realtime WebSocket Subscriptions
  useEffect(() => {
    if (typeof window === "undefined" || !supabase) return;

    const lessonsChannel = supabase
      .channel("realtime:public:lessons")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "lessons" },
        (payload) => {
          lastSyncRef.current = Date.now();
          invalidateCatalogQueries();
          void qc.invalidateQueries({ queryKey: ["admin-catalog"] });

          if (payload.eventType === "INSERT") {
            const newLesson = payload.new as { published?: boolean; title?: string } | null;
            if (newLesson && newLesson.published) {
              toast.info(`New lecture live: ${newLesson.title}`, {
                duration: 5000,
                description: "Curriculum has been updated with the latest content.",
              });
            }
          }
        },
      )
      .subscribe();

    const chaptersChannel = supabase
      .channel("realtime:public:chapters")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chapters" },
        () => {
          lastSyncRef.current = Date.now();
          invalidateCatalogQueries();
          void qc.invalidateQueries({ queryKey: ["admin-catalog"] });
        },
      )
      .subscribe();

    const subjectsChannel = supabase
      .channel("realtime:public:subjects")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "subjects" },
        () => {
          lastSyncRef.current = Date.now();
          invalidateCatalogQueries();
          void qc.invalidateQueries({ queryKey: ["admin-catalog"] });
        },
      )
      .subscribe();

    const testsChannel = supabase
      .channel("realtime:public:tests")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tests" },
        () => {
          lastSyncRef.current = Date.now();
          invalidateCatalogQueries();
          void qc.invalidateQueries({ queryKey: ["admin-catalog"] });
        },
      )
      .subscribe();

    const notificationsChannel = supabase
      .channel("realtime:public:notifications")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications" },
        (payload) => {
          lastSyncRef.current = Date.now();
          void qc.invalidateQueries({ queryKey: ["my-notifications"] });
          void qc.invalidateQueries({ queryKey: ["admin-notifications"] });

          if (payload.eventType === "INSERT") {
            const notif = payload.new as { target_class?: number | null; title?: string; message?: string } | null;
            if (notif && (!notif.target_class || notif.target_class === activeClass)) {
              toast(notif.title || "New Announcement", {
                description: notif.message,
                duration: 6000,
              });
            }
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(lessonsChannel);
      void supabase.removeChannel(chaptersChannel);
      void supabase.removeChannel(subjectsChannel);
      void supabase.removeChannel(testsChannel);
      void supabase.removeChannel(notificationsChannel);
    };
  }, [qc, activeClass, invalidateCatalogQueries]);
}

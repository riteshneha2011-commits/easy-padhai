import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useAuth } from "./use-auth";
import { updateMyClassLevel } from "@/lib/profile.functions";
import { getCatalog } from "@/lib/content.functions";
import {
  DEFAULT_CLASS_LEVEL,
  normalizeClassLevel,
  classOrdinalLabel,
  getAllActiveClasses,
  saveCustomClass,
  getCustomClasses,
} from "@/lib/classes";

const STORAGE_KEY = "easy-padhai-active-class";

function parseClassFromSearch(searchStr: string | undefined): number | null {
  if (!searchStr) return null;
  try {
    const params = new URLSearchParams(searchStr);
    const raw = params.get("class");
    if (!raw) return null;
    const n = Number(raw);
    return !Number.isNaN(n) && n > 0 && Number.isInteger(n) ? n : null;
  } catch {
    return null;
  }
}

export function useActiveClass() {
  const { user, profile, refresh } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });
  const chapterClass = useRouterState({
    select: (s) => {
      const match = s.matches.find((m) => m.routeId === "/learn/$slug");
      const loaderData = match?.loaderData as
        | { chapter?: { subjects?: { class_level?: number | null } | null } | null }
        | undefined;
      const lvl = loaderData?.chapter?.subjects?.class_level;
      return typeof lvl === "number" && lvl > 0 ? lvl : null;
    },
  });

  const urlClass = useMemo(() => parseClassFromSearch(searchStr), [searchStr]);

  // Query catalog data so all components dynamically discover all classes with content in the database
  const { data: catalogSubjects } = useQuery({
    queryKey: ["catalog"],
    queryFn: () => getCatalog(),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });

  const [customClasses, setCustomClasses] = useState<number[]>(() => getCustomClasses());

  const dbClasses = useMemo(() => {
    return (catalogSubjects ?? []).map((s) => s.class_level).filter(Boolean);
  }, [catalogSubjects]);

  const allClasses = useMemo(() => {
    return getAllActiveClasses([...dbClasses, ...customClasses]).filter((c) => c >= 9 && c <= 12);
  }, [dbClasses, customClasses]);

  const [storedClass, setStoredClass] = useState<number>(() => {
    if (profile?.class_level) return normalizeClassLevel(profile.class_level);
    return DEFAULT_CLASS_LEVEL;
  });

  // Always prefer ?class= in the URL (when in public Class 9–12 range), then chapter's class
  const publicUrlClass = urlClass && urlClass >= 9 && urlClass <= 12 ? urlClass : null;
  const activeClass = publicUrlClass ?? (chapterClass && chapterClass >= 9 && chapterClass <= 12 ? chapterClass : null) ?? (storedClass >= 9 && storedClass <= 12 ? storedClass : DEFAULT_CLASS_LEVEL);

  // Client-side initialization from localStorage after initial render to prevent SSR hydration mismatch
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (profile?.class_level) return;
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const norm = normalizeClassLevel(saved);
        if (norm !== DEFAULT_CLASS_LEVEL) {
          setStoredClass(norm);
        }
      }
    } catch {
      // ignore
    }
  }, [profile?.class_level]);

  // Track whether we synced the logged-in user's profile class
  const syncedUserIdRef = useRef<string | null>(null);

  // Sync when user logs in or profile loads (without overriding explicit URL ?class=!)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (user && profile?.class_level) {
      if (syncedUserIdRef.current !== user.id) {
        syncedUserIdRef.current = user.id;
        const norm = normalizeClassLevel(profile.class_level);
        setStoredClass(norm);
        if (!urlClass) {
          try {
            localStorage.setItem(STORAGE_KEY, String(norm));
          } catch {
            // ignore
          }
        }
      }
    } else if (!user) {
      syncedUserIdRef.current = null;
    }
  }, [user, profile?.class_level, urlClass]);

  // Sync across components and browser tabs
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleCustomChange = () => {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) setStoredClass(normalizeClassLevel(saved));
      } catch {
        // ignore
      }
    };

    const handleClassesChange = () => {
      setCustomClasses(getCustomClasses());
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        setStoredClass(normalizeClassLevel(e.newValue));
      }
      if (e.key === "easypadhai_custom_classes") {
        setCustomClasses(getCustomClasses());
      }
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener("easy-padhai-class-changed", handleCustomChange);
    window.addEventListener("easypadhai-classes-updated", handleClassesChange);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("easy-padhai-class-changed", handleCustomChange);
      window.removeEventListener("easypadhai-classes-updated", handleClassesChange);
    };
  }, []);

  const switchClass = useCallback(
    async (newLevel: number) => {
      const norm = normalizeClassLevel(newLevel);
      setStoredClass(norm);
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(STORAGE_KEY, String(norm));
          window.dispatchEvent(new Event("easy-padhai-class-changed"));
        } catch {
          // ignore
        }
      }

      // Keep URL ?class= in sync on /learn and / (clearing subject/chapter on /learn)
      const isLearnIndex = pathname === "/learn" || pathname === "/learn/";
      if (isLearnIndex) {
        void navigate({
          to: "/learn",
          search: { class: norm },
          replace: true,
        });
      } else if (pathname === "/") {
        void navigate({
          to: "/",
          search: { class: norm },
          replace: true,
        });
      }

      if (user) {
        try {
          await updateMyClassLevel({ data: { class_level: norm } });
          void refresh();
        } catch (err) {
          console.error("profile class update error", err);
        }
      }
    },
    [user, refresh, navigate, pathname],
  );

  const addClass = useCallback((newLevel: number) => {
    const updated = saveCustomClass(newLevel);
    setCustomClasses(getCustomClasses());
    return updated;
  }, []);

  return {
    activeClass,
    switchClass,
    addClass,
    allClasses,
    classLabel: classOrdinalLabel,
  };
}

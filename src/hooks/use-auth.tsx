import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { startSession } from "@/lib/credits.functions";
import { getMyProfile } from "@/lib/profile.functions";
import { REF_STORAGE_KEY } from "@/lib/credits";
import { soundFx } from "@/lib/sound-effects";
import { trackEvent } from "@/lib/analytics";

export type AppRole = "admin" | "teacher" | "student";

type Profile = {
  id: string;
  full_name: string | null;
  class_level: number | null;
  total_xp: number;
  avatar_url: string | null;
  credits: number;
  referral_code: string | null;
  phone: string | null;
  onboarding_completed: boolean;
};

type AuthValue = {
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  credits: number;
  roles: AppRole[];
  isStaff: boolean;
  isAdmin: boolean;
  refresh: () => Promise<void>;
  addCreditsAndXp: (deltaCredits: number, deltaXp: number) => void;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [loading, setLoading] = useState(true);
  const bootstrapped = useRef<string | null>(null);

  const load = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      setProfile(null);
      setRoles([]);
      return;
    }
    const [profileRow, { data: roleRows }] = await Promise.all([
      getMyProfile().catch(() => null),
      supabase.from("user_roles").select("role").eq("user_id", userId),
    ]);
    setProfile((profileRow ?? null) as Profile | null);
    setRoles(((roleRows ?? []) as { role: AppRole }[]).map((r) => r.role));
  }, []);

  useEffect(() => {
    let active = true;

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      void load(nextSession?.user?.id);
    });

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      void load(data.session?.user?.id).finally(() => setLoading(false));
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [load]);

  // Daily credit bonus + referral attachment + first-time Google OAuth signup GA4 event, once per session.
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || bootstrapped.current === userId) return;
    bootstrapped.current = userId;

    // Detect first-time Google OAuth signup (not returning login) with zero PII in params
    try {
      const u = session.user;
      const isGoogle =
        u.app_metadata?.provider === "google" ||
        (Array.isArray(u.identities) && u.identities.some((id) => id.provider === "google"));
      const createdMs = u.created_at ? Date.parse(u.created_at) : 0;
      const lastSignInMs = u.last_sign_in_at ? Date.parse(u.last_sign_in_at) : 0;
      const isFirstSignIn = createdMs > 0 && lastSignInMs > 0 && Math.abs(lastSignInMs - createdMs) < 60_000;
      const signupFlagKey = `ep_ga_signup_done_${userId}`;
      if (isGoogle && isFirstSignIn && typeof window !== "undefined" && !localStorage.getItem(signupFlagKey)) {
        localStorage.setItem(signupFlagKey, "1");
        trackEvent("signup_complete");
      }
    } catch {
      /* non-critical */
    }

    const refCode = typeof window === "undefined" ? null : window.localStorage.getItem(REF_STORAGE_KEY);

    startSession({ data: { refCode } })
      .then((result) => {
        if (refCode) window.localStorage.removeItem(REF_STORAGE_KEY);
        if (result?.referral?.attached) {
          toast.success("Referral applied — bonus credits land when you finish your first lesson 🎁");
        }
        if (result?.streakBonus && result.streakBonus > 0) {
          soundFx.playSuccess();
          toast.success(`🔥 ${result.streak}-Day Streak Milestone! +${result.streakBonus} bonus credits! 🎉`);
        } else if (result?.awarded) {
          const streakText = result.streak ? ` · 🔥 Day ${result.streak} Streak` : "";
          toast.success(`Daily visit bonus: +${result.awarded} credits${streakText}`);
        }
        void load(userId);
        void qc.invalidateQueries({ queryKey: ["wallet"] });
        void qc.invalidateQueries({ queryKey: ["dashboard"] });
        void qc.invalidateQueries({ queryKey: ["my-profile"] });
      })
      .catch(() => {
        /* non-critical */
      });
  }, [session?.user?.id, load, qc]);

  // Realtime subscription: live updates across all tabs/windows when profile, credits, or streak changes
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;

    const channel = supabase
      .channel(`user-sync-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles", filter: `id=eq.${userId}` },
        (payload) => {
          if (payload.new && typeof payload.new === "object") {
            const updated = payload.new as Partial<Profile>;
            setProfile((prev) => (prev ? { ...prev, ...updated } : (updated as Profile)));
          }
          void qc.invalidateQueries({ queryKey: ["dashboard"] });
          void qc.invalidateQueries({ queryKey: ["wallet"] });
          void qc.invalidateQueries({ queryKey: ["my-profile"] });
          void qc.invalidateQueries({ queryKey: ["leaderboard"] });
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "streaks", filter: `user_id=eq.${userId}` },
        () => {
          void qc.invalidateQueries({ queryKey: ["dashboard"] });
          void qc.invalidateQueries({ queryKey: ["wallet"] });
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "credit_events", filter: `user_id=eq.${userId}` },
        () => {
          void qc.invalidateQueries({ queryKey: ["wallet"] });
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "user_badges", filter: `user_id=eq.${userId}` },
        () => {
          void qc.invalidateQueries({ queryKey: ["dashboard"] });
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "lesson_progress", filter: `user_id=eq.${userId}` },
        () => {
          void qc.invalidateQueries({ queryKey: ["dashboard"] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [session?.user?.id, qc]);

  const addCreditsAndXp = useCallback((deltaCredits: number, deltaXp: number) => {
    setProfile((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        credits: (prev.credits ?? 0) + deltaCredits,
        total_xp: (prev.total_xp ?? 0) + deltaXp,
      };
    });
  }, []);

  const refresh = useCallback(async () => {
    await Promise.all([
      load(session?.user?.id),
      qc.invalidateQueries({ queryKey: ["wallet"] }),
      qc.invalidateQueries({ queryKey: ["dashboard"] }),
      qc.invalidateQueries({ queryKey: ["my-profile"] }),
      qc.invalidateQueries({ queryKey: ["leaderboard"] }),
    ]);
  }, [load, session?.user?.id, qc]);

  const value = useMemo<AuthValue>(
    () => ({
      loading,
      session,
      user: session?.user ?? null,
      profile,
      credits: profile?.credits ?? 0,
      roles,
      isStaff: roles.includes("admin") || roles.includes("teacher"),
      isAdmin: roles.includes("admin"),
      refresh,
      addCreditsAndXp,
      signOut: async () => {
        bootstrapped.current = null;
        await supabase.auth.signOut();
      },
    }),
    [loading, session, profile, roles, refresh, addCreditsAndXp],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import {
  Coins,
  Copy,
  Flame,
  Gift,
  Share2,
  Users,
  Sparkles,
  Download,
  BookOpen,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { trackEvent } from "@/lib/analytics";
import { getWallet } from "@/lib/credits.functions";
import { useAuth } from "@/hooks/use-auth";
import {
  CREDIT_REWARDS,
  nextStreakMilestone,
  referralLink,
  whatsappShare,
} from "@/lib/credits";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RouteLoadingSkeleton } from "@/components/route-loading-skeleton";

export const Route = createFileRoute("/wallet")({
  head: () => ({
    meta: [
      { title: "Free Access & Study Coins — Easy Padhai" },
      {
        name: "description",
        content:
          "Online learning is free for students. No card needed. Study Coins are only for offline downloads.",
      },
      { property: "og:title", content: "Free Access & Study Coins — Easy Padhai" },
      {
        property: "og:description",
        content:
          "Online learning is free for students. No card needed. Study Coins are only for offline downloads.",
      },
      { property: "og:image", content: "https://ep.studytube.co.in/og-easy-padhai.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://ep.studytube.co.in/og-easy-padhai.png" },
    ],
  }),
  component: WalletPage,
});

function WalletPage() {
  const { user, loading } = useAuth();
  const fetchWallet = useServerFn(getWallet);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ["wallet", user?.id],
    queryFn: () => fetchWallet(),
    enabled: Boolean(user),
  });

  // Public explanation page for logged-out visitors (no silent redirect to /auth)
  if (!loading && !user) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-10 sm:py-14 space-y-8">
        <div className="space-y-3 text-center max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3.5 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-300">
            <ShieldCheck className="size-3.5" /> Clear &amp; Honest Pricing
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
            Free Online Learning &amp; Study Coins
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
            No surprise paywall. Here is exactly what is free, what Study Coins are, and how inviting friends works.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="rounded-3xl border-emerald-500/30 bg-card p-5 space-y-2.5">
            <div className="flex size-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-5" />
            </div>
            <h2 className="font-display text-base font-bold text-foreground">What is free</h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Online learning is free for students. No card needed. <strong>Study Coins are only for offline downloads.</strong> You can browse and try samples even without signing up.
            </p>
          </Card>

          <Card className="rounded-3xl border-border/80 bg-card p-5 space-y-2.5">
            <div className="flex size-10 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Coins className="size-5" />
            </div>
            <h2 className="font-display text-base font-bold text-foreground">What Study Coins do</h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Study Coins are <strong>free reward points</strong> earned by visiting daily, finishing lectures, keeping streaks, and inviting friends. They are used only for <strong>offline audio downloads</strong> (10 coins per lecture).
            </p>
          </Card>

          <Card className="rounded-3xl border-border/80 bg-card p-5 space-y-2.5">
            <div className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Gift className="size-5" />
            </div>
            <h2 className="font-display text-base font-bold text-foreground">Invite &amp; earn coins</h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              When a classmate joins with your invite link and finishes their first lesson, both of you receive <strong>+{CREDIT_REWARDS.referral} Study Coins</strong>. If coins run out, online streaming stays completely free.
            </p>
          </Card>
        </div>

        <Card className="rounded-3xl border-border/80 bg-card p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-foreground">How students earn Study Coins</h2>
          <div className="grid gap-2 sm:grid-cols-2 text-xs sm:text-sm">
            <Row label="Welcome bonus on sign up" value={`+${CREDIT_REWARDS.welcome} Coins`} />
            <Row label="Daily study visit" value={`+${CREDIT_REWARDS.dailyLogin} Coins`} />
            <Row label="Completing a lecture" value={`+${CREDIT_REWARDS.lessonComplete} Coins`} />
            <Row label="Every 10 min of active study" value={`+${CREDIT_REWARDS.studyBlock} Coins`} />
            <Row
              label="Completing a quiz"
              value={`+${CREDIT_REWARDS.testSubmitted} to +${CREDIT_REWARDS.testSubmitted + CREDIT_REWARDS.testPassedBonus} Coins`}
            />
            <Row label="Inviting a classmate" value={`+${CREDIT_REWARDS.referral} Coins`} />
          </div>
          <div className="pt-3 flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg" className="rounded-full font-bold gap-1.5 shadow-glow">
              <Link to="/auth">
                Sign in to get your invite link <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-full font-semibold">
              <Link to="/learn" search={{}}>Browse Chapters First</Link>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (loading || isLoading || !data) {
    return <RouteLoadingSkeleton />;
  }

  const link = data.referralCode && origin ? referralLink(origin, data.referralCode) : "";
  const milestone = nextStreakMilestone(data.streak);

  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard.");
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-3.5 sm:px-6 py-6 sm:py-10 pb-28 sm:pb-12 min-w-0 overflow-x-hidden space-y-6 sm:space-y-8">
      {/* 1. Header Banner */}
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
          <Coins className="size-3.5" /> Free Access &amp; Study Coins
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
          Study Coins &amp; Invite Friends
        </h1>
        <p className="text-sm text-muted-foreground max-w-2xl leading-relaxed">
          Online learning is free for students. No card needed. Study Coins are only for offline downloads (10 coins per lecture).
        </p>
      </div>

      {/* 2. Stat Cards Grid */}
      <div className="grid gap-4 sm:grid-cols-3">
        {/* Coin Balance */}
        <Card className="rounded-3xl bg-gradient-to-br from-primary to-orange-600 text-primary-foreground shadow-sm">
          <CardContent className="p-5 sm:p-6 space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider opacity-85">
                <Coins className="size-4" /> Study Coins
              </span>
              <Badge className="bg-white/20 text-white font-extrabold text-[10px] border-0">
                Free Rewards
              </Badge>
            </div>
            <p className="font-display text-4xl sm:text-5xl font-black">{data.credits}</p>
            <p className="text-xs opacity-90 font-medium">
              Used for offline downloads (10 coins / lecture)
            </p>
          </CardContent>
        </Card>

        {/* Learning Streak */}
        <Card className="rounded-3xl border-border/70 bg-card shadow-xs">
          <CardContent className="p-5 sm:p-6 space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <Flame className="size-4 text-orange-500" /> Daily Streak
              </span>
              <Badge variant="secondary" className="font-bold text-[10px]">
                Consistency
              </Badge>
            </div>
            <p className="font-display text-4xl sm:text-5xl font-black text-foreground">
              {data.streak} <span className="text-xl font-bold text-muted-foreground">days</span>
            </p>
            <p className="text-xs text-muted-foreground font-medium">
              {milestone
                ? `Reach Day ${milestone.day} for +${milestone.credits} Study Coins`
                : "All streak milestone bonuses claimed"}
            </p>
          </CardContent>
        </Card>

        {/* Study Circle / Referrals */}
        <Card className="rounded-3xl border-border/70 bg-card shadow-xs">
          <CardContent className="p-5 sm:p-6 space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <Users className="size-4 text-blue-500" /> Invited Friends
              </span>
              <Badge variant="secondary" className="font-bold text-[10px]">
                Referrals
              </Badge>
            </div>
            <p className="font-display text-4xl sm:text-5xl font-black text-foreground">
              {data.referrals.length}{" "}
              <span className="text-xl font-bold text-muted-foreground">
                {data.referrals.length === 1 ? "friend" : "friends"}
              </span>
            </p>
            <p className="text-xs text-muted-foreground font-medium">
              +{data.earnedFromReferrals} Study Coins earned from invites
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 3. Where Study Coins Are Used (Honest Match to Code) */}
      <Card className="rounded-3xl border-border/80 bg-card p-5 sm:p-6 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary font-bold shrink-0">
              <Download className="size-5" />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-foreground">
                Offline Audio Downloads — 10 Study Coins / Lecture
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Save lectures to your device storage so you can listen without internet. Everything online stays free even if your coin balance reaches 0.
              </p>
            </div>
          </div>
          <Button asChild variant="outline" size="sm" className="rounded-full text-xs font-bold">
            <Link to="/offline">View My Downloads</Link>
          </Button>
        </div>
      </Card>

      {/* 4. Referral & Invite Section */}
      <Card className="rounded-3xl border-primary/30 bg-primary/5 p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Gift className="size-5 text-primary" />
            <h3 className="font-display text-lg sm:text-xl font-bold text-foreground">
              Invite Classmates &amp; Earn +{CREDIT_REWARDS.referral} Study Coins
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            When a friend joins with your invite code and completes their first lesson, both of you receive +{CREDIT_REWARDS.referral} Study Coins.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <code className="rounded-2xl bg-card border border-border/80 px-4 py-2 font-display text-base font-extrabold tracking-wider text-foreground">
            {data.referralCode ?? "—"}
          </code>
          <Button variant="outline" className="rounded-full text-xs font-bold gap-1.5" onClick={() => { trackEvent("referral_click", { share_channel: "copy_code" }); void copy(data.referralCode ?? ""); }}>
            <Copy className="size-3.5" /> Copy Code
          </Button>
          <Button variant="outline" className="rounded-full text-xs font-bold gap-1.5" onClick={() => { trackEvent("referral_click", { share_channel: "copy_link" }); void copy(link); }} disabled={!link}>
            <Copy className="size-3.5" /> Copy Invite Link
          </Button>
          <Button asChild className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1.5 shadow-sm" disabled={!link}>
            <a href={link ? whatsappShare(link) : "#"} target="_blank" rel="noreferrer" onClick={() => trackEvent("referral_click", { share_channel: "whatsapp" })}>
              <Share2 className="size-3.5" /> Share on WhatsApp
            </a>
          </Button>
        </div>

        {data.referrals.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-border/40">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Your Joined Friends ({data.referrals.length})
            </span>
            <div className="grid gap-2 sm:grid-cols-2">
              {data.referrals.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-2xl bg-card border border-border/60 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-bold text-foreground truncate">{r.name}</span>
                  <Badge variant={r.status === "qualified" ? "default" : "outline"} className="rounded-full text-[10px] font-bold shrink-0">
                    {r.status === "qualified" ? `+${r.credits} coins` : "Waiting for 1st lesson"}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* 5. How to Earn Coins & History Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="rounded-3xl border-border/80 bg-card p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h3 className="font-display text-lg font-bold text-foreground flex items-center gap-2">
              <Sparkles className="size-4 text-primary" /> How to Earn Study Coins
            </h3>
            <p className="text-xs text-muted-foreground">
              Every study activity automatically adds Study Coins to your account.
            </p>
          </div>

          <div className="space-y-2 text-xs sm:text-sm">
            <Row label="Welcome bonus on sign up" value={`+${CREDIT_REWARDS.welcome} Coins`} />
            <Row label="Daily Study Visit" value={`+${CREDIT_REWARDS.dailyLogin} Coins`} />
            <Row label="Completing a Lecture" value={`+${CREDIT_REWARDS.lessonComplete} Coins + 10 XP`} />
            <Row label="Every 10 Mins of Active Study" value={`+${CREDIT_REWARDS.studyBlock} Coins`} />
            <Row
              label="Completing a Chapter Quiz"
              value={`+${CREDIT_REWARDS.testSubmitted} to +${CREDIT_REWARDS.testSubmitted + CREDIT_REWARDS.testPassedBonus} Coins`}
            />
            <Row label="Consecutive Day Streaks (3/7/14/30)" value="+20 to +250 Coins" />
            <Row label="Inviting a Classmate" value={`+${CREDIT_REWARDS.referral} Coins`} />
          </div>

          <div className="rounded-2xl bg-primary/5 border border-primary/20 p-3 text-xs text-muted-foreground flex items-center gap-2">
            <BookOpen className="size-4 text-primary shrink-0" />
            <span>
              All live online lectures, summaries, and tests are <strong>free</strong>. Study Coins have no cash value.
            </span>
          </div>
        </Card>

        <Card className="rounded-3xl border-border/80 bg-card p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h3 className="font-display text-lg font-bold text-foreground">
              Coin Activity History
            </h3>
            <p className="text-xs text-muted-foreground">
              Recent Study Coins earned and used.
            </p>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {data.events.length === 0 && (
              <div className="p-8 text-center text-xs text-muted-foreground border border-dashed rounded-2xl">
                No coin activity yet.{" "}
                <Link to="/learn" search={{}} className="text-primary font-bold hover:underline">
                  Start listening to a lecture →
                </Link>
              </div>
            )}
            {data.events.map((e) => (
              <div
                key={e.id}
                className="flex items-center justify-between gap-3 text-xs sm:text-sm p-2.5 rounded-2xl bg-secondary/40 border border-border/40"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-foreground">{e.reason}</p>
                  <p className="text-[10px] text-muted-foreground font-semibold">
                    {new Date(e.created_at as string).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
                <span
                  className={
                    e.delta >= 0
                      ? "font-display font-extrabold text-emerald-600 dark:text-emerald-400 shrink-0"
                      : "font-display font-bold text-muted-foreground shrink-0"
                  }
                >
                  {e.delta >= 0 ? `+${e.delta}` : `${e.delta}`} coins
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-2xl bg-secondary/50 px-3.5 py-2.5">
      <span className="font-medium text-foreground">{label}</span>
      <span className="font-display font-bold text-primary">{value}</span>
    </div>
  );
}

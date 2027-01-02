import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { useState, useRef, useEffect, useMemo } from "react";
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  Flame,
  Headphones,
  FileText,
  PlayCircle,
  Sparkles,
  CheckCircle2,
  XCircle,
  Check,
  Play,
  Pause,
  GraduationCap,
  ShieldCheck,
  Zap,
  Atom,
  Calculator,
  Globe,
  Coins,
  Youtube,
  Instagram,
  Facebook,
  Loader2,
  Download,
  RotateCcw,
  MessageCircle,
  Mail,
  Clock,
  Building2,
} from "lucide-react";
import { getCatalog, getCatalogStats } from "@/lib/content.functions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/use-auth";
import { useActiveClass } from "@/hooks/use-active-class";
import {
  DEFAULT_CLASS_LEVEL,
  getAllActiveClasses,
  classLabel,
  isFoundationClass,
} from "@/lib/classes";
import { detectSubjectCategory } from "@/lib/subject-category";
import { getComingSoonSubjects, cleanPlainDescription } from "@/lib/coming-soon-subjects";
import { SITE_CONTACT } from "@/components/site-footer";
import { RouteLoadingSkeleton } from "@/components/route-loading-skeleton";
import { cn } from "@/lib/utils";
import { trackEvent } from "@/lib/analytics";

const catalogQuery = queryOptions({
  queryKey: ["catalog"],
  queryFn: () => getCatalog(),
  staleTime: 60_000,
});

const catalogStatsQuery = queryOptions({
  queryKey: ["catalog-stats"],
  queryFn: () => getCatalogStats(),
  staleTime: 60_000,
});

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>) => ({
    class: search.class ? Number(search.class) : undefined,
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(catalogQuery),
      context.queryClient.ensureQueryData(catalogStatsQuery),
    ]),
  pendingComponent: RouteLoadingSkeleton,
  head: () => ({
    meta: [
      { title: "Easy Padhai — Class 9–12 audio-first learning in simple Hinglish" },
      {
        name: "description",
        content:
          "Class 9–12 chapters, made easy with audio-first learning in simple Hinglish. Guided by Ritesh Sir (IIT Bombay, Engineering Physics 2004 · Ex-Resonance Kota · 22 yrs teaching).",
      },
      { property: "og:title", content: "Easy Padhai — Class 9–12 audio-first learning" },
      {
        property: "og:description",
        content:
          "Listen, watch (where available), revise, and practice Class 9–12 chapters in simple Hinglish. Online learning is free for students.",
      },
      { property: "og:image", content: "https://ep.studytube.co.in/og-easy-padhai.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://ep.studytube.co.in/og-easy-padhai.png" },
    ],
  }),
  component: Home,
});

const steps = [
  { icon: Headphones, title: "Listen", body: "Audio lectures for your commute, walk, or bedtime revision." },
  { icon: PlayCircle, title: "Watch", body: "Video explanations where available to visualise key ideas." },
  { icon: BookOpen, title: "Revise", body: "Short summary notes for quick pre-exam recall." },
  { icon: FileText, title: "Practice", body: "Chapter and lecture tests with instant solutions." },
];

const SAMPLE_MCQ = {
  question:
    "Which law explains why a passenger falls backward when a vehicle suddenly accelerates forward?",
  options: [
    "Newton's Third Law",
    "Newton's First Law (Law of Inertia)",
    "Newton's Second Law (F = ma)",
  ],
  correctIndex: 1,
  solution:
    "The body has inertia of rest and resists the sudden forward motion of the vehicle, so it feels pushed backward.",
} as const;

function getSubjectIcon(name: string) {
  const n = name.toLowerCase();
  if (n.includes("math")) return Calculator;
  if (n.includes("social") || n.includes("history") || n.includes("geography")) return Globe;
  if (n.includes("english") || n.includes("hindi")) return BookOpen;
  return Atom;
}

function subjectSummary(name: string, classNum: number): string {
  const n = name.toLowerCase();
  if (n.includes("physics")) {
    return `Class ${classNum} Physics concepts, derivations, and exam-focused revision.`;
  }
  if (n.includes("chemistry")) {
    return `Class ${classNum} Chemistry reactions, laws, and clear concept notes.`;
  }
  if (n.includes("biology")) {
    return `Class ${classNum} Biology processes, diagrams, and quick recall notes.`;
  }
  if (n.includes("math")) {
    return `Class ${classNum} Maths formulas, step-by-step logic, and chapter tests.`;
  }
  if (n.includes("social")) {
    return `History, Geography, Civics, and Economics in simple Hinglish.`;
  }
  if (n.includes("english")) {
    return `Flamingo prose, poetry, and Vistas chapter walkthroughs with board focus.`;
  }
  if (n.includes("hindi")) {
    return `Aaroh & Vitan chapter summaries, grammar, and board exam guidance.`;
  }
  return `Class ${classNum} ${name} audio lectures, summaries, and practice tests.`;
}

function Home() {
  const { data: subjects } = useSuspenseQuery(catalogQuery);
  const { data: catalogStats } = useSuspenseQuery(catalogStatsQuery);
  const { user } = useAuth();
  const navigate = useNavigate();
  const { activeClass, switchClass, allClasses } = useActiveClass();

  useEffect(() => {
    if (user) {
      void navigate({ to: "/learn", replace: true });
    }
  }, [user, navigate]);

  const availableClasses = useMemo(() => {
    const dbClasses = subjects
      .filter((s) => s.chapters.length > 0)
      .map((s) => s.class_level)
      .filter(Boolean);
    return getAllActiveClasses([...dbClasses, ...allClasses]).filter((cls) =>
      subjects.some((s) => s.class_level === cls && s.chapters.length > 0),
    );
  }, [subjects, allClasses]);

  const coreClasses = useMemo(
    () => availableClasses.filter((cls) => !isFoundationClass(cls)),
    [availableClasses],
  );

  const [selectedClass, setSelectedClass] = useState<number>(() =>
    availableClasses.includes(activeClass) ? activeClass : DEFAULT_CLASS_LEVEL,
  );

  useEffect(() => {
    if (activeClass && activeClass !== selectedClass && availableClasses.includes(activeClass)) {
      setSelectedClass(activeClass);
    }
  }, [activeClass, availableClasses, selectedClass]);

  const handleSelectClass = (cls: number) => {
    setSelectedClass(cls);
    void switchClass(cls);
  };

  const classSubjects = useMemo(
    () => subjects.filter((s) => s.class_level === selectedClass),
    [subjects, selectedClass],
  );

  const liveClassSubjects = useMemo(
    () => classSubjects.filter((s) => s.chapters.length > 0),
    [classSubjects],
  );

  const emptyClassSubjects = useMemo(
    () => classSubjects.filter((s) => s.chapters.length === 0),
    [classSubjects],
  );

  const comingSoonSlots = useMemo(
    () => getComingSoonSubjects(selectedClass, classSubjects),
    [selectedClass, classSubjects],
  );

  // Flatten live chapters (chapters with at least 1 published lesson) for the selected class
  const classChapters = useMemo(() => {
    return liveClassSubjects.flatMap((sub) =>
      sub.chapters
        .filter((chap) => chap.lessonCount > 0)
        .map((chap) => {
          const audioCount = chap.lessons.filter((l) => l.hasAudio && l.kind !== "summary").length;
          return {
            ...chap,
            audioCount,
            parentSubjectName: sub.name,
            subjectCategory: detectSubjectCategory(chap.slug, chap.title, sub.name),
          };
        }),
    );
  }, [liveClassSubjects]);

  // Verified live totals from the central server-side stats layer (Class 9–12, public only)
  const liveStats = catalogStats;

  // First real chapter test for the playable sample MCQ CTA
  const firstSampleTestId = useMemo(() => {
    for (const s of subjects) {
      if (s.class_level !== 9) continue;
      for (const ch of s.chapters) {
        if (ch.testId) return ch.testId;
      }
    }
    return null;
  }, [subjects]);

  const spotlightChapters = useMemo(() => {
    const withAudio = classChapters.filter((c) => c.audioCount > 0);
    const pool = withAudio.length > 0 ? withAudio : classChapters;
    return pool.slice(0, 3);
  }, [classChapters]);

  return (
    <div className="space-y-14 sm:space-y-20 pb-16">
      {/* 1. HERO SECTION */}
      <section className="relative overflow-hidden pt-8 pb-12 md:py-16 border-b border-border/40 bg-card/30">
        <div className="mx-auto grid w-full max-w-6xl gap-8 md:gap-10 px-4 md:grid-cols-12 md:items-center min-w-0">
          <div className="space-y-5 sm:space-y-6 md:col-span-7 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-primary shadow-sm max-w-full">
              <Sparkles className="size-3.5 shrink-0" />
              <span>Class 9–12 · Audio-First Learning</span>
            </span>

            <h1 className="text-3xl sm:text-5xl font-extrabold leading-[1.12] text-foreground tracking-tight break-words">
              Class 9–12 chapters, made easy with{" "}
              <span className="text-primary underline decoration-primary/30 decoration-wavy underline-offset-8">
                audio-first learning
              </span>{" "}
              in simple Hinglish.
            </h1>

            {/* Single Hero Visual on mobile */}
            <div className="md:hidden relative overflow-hidden rounded-2xl border-2 border-primary/30 shadow-md bg-card w-full min-w-0">
              <picture>
                <source srcSet="/hero-audio-illustration.webp" type="image/webp" />
                <img
                  src="/hero-audio-illustration.jpg"
                  alt="Students listening to audio lessons while commuting, walking, and before bed"
                  width={960}
                  height={720}
                  loading="eager"
                  fetchPriority="high"
                  className="w-full aspect-[4/3] object-cover object-center"
                />
              </picture>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent p-3 text-white">
                <p className="text-xs font-bold flex items-center gap-1.5 text-amber-300">
                  <Headphones className="size-3.5" /> Listen anywhere, anytime
                </p>
                <p className="text-[11px] text-slate-200 mt-0.5">
                  Commute · Walking · Bedtime{liveStats?.audioLectures ? ` · ${liveStats.audioLectures} audio lectures` : ""}
                </p>
              </div>
            </div>

            <p className="max-w-xl text-sm sm:text-lg text-muted-foreground leading-relaxed">
              Listen, Watch, Revise, and Practice — with less screen fatigue. Guided by Ritesh Sir (IIT Bombay, Engineering Physics 2004 · Ex-Resonance Kota · 22 years teaching experience).
            </p>

            {/* Primary CTAs */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1 w-full">
              <Button
                asChild
                size="lg"
                className="rounded-full shadow-glow font-bold text-sm sm:text-base px-6 sm:px-8 h-12 w-full sm:w-auto text-center justify-center"
              >
                <Link to="/learn" search={{}}>
                  Explore Class 9–12 Chapters
                  <ArrowRight className="size-4 ml-1.5 shrink-0" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="rounded-full font-semibold h-12 w-full sm:w-auto px-5 sm:px-7 text-center justify-center"
              >
                <Link to="/about">About Ritesh Sir</Link>
              </Button>
            </div>

            {/* Verified quick facts (database-driven, Class 9–12 public only) */}
            <div className="flex flex-wrap items-center gap-3 sm:gap-5 pt-1 text-xs sm:text-sm font-medium text-muted-foreground w-full">
              {liveStats && (
                <>
                  <span className="flex items-center gap-1.5">
                    <BookOpen className="size-4 text-primary shrink-0" />
                    {liveStats.liveChapters} live chapters (Class 9–12)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Headphones className="size-4 text-primary shrink-0" />
                    {liveStats.audioLectures} audio lectures
                  </span>
                  <span className="flex items-center gap-1.5">
                    <FileText className="size-4 text-primary shrink-0" />
                    {liveStats.publishedQuizzes} practice quizzes
                  </span>
                </>
              )}
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                Free · unlimited practice
              </span>
            </div>

            {/* 4 Steps Grid on Mobile */}
            <div className="grid grid-cols-1 xs:grid-cols-2 gap-2.5 pt-2 md:hidden w-full min-w-0">
              {steps.map((step) => (
                <Card
                  key={step.title}
                  className="rounded-2xl border-border/70 p-3 bg-card/90 shadow-sm flex items-start gap-2.5 min-w-0"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary mt-0.5">
                    <step.icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-xs font-bold leading-snug text-foreground">{step.title}</h2>
                    <p className="text-[11px] text-muted-foreground leading-snug mt-0.5 break-words">
                      {step.body}
                    </p>
                  </div>
                </Card>
              ))}
            </div>
          </div>

          {/* Desktop Right Column */}
          <div className="hidden md:flex md:col-span-5 flex-col gap-4">
            <div className="relative overflow-hidden rounded-3xl border-2 border-primary/30 shadow-2xl bg-card">
              <picture>
                <source srcSet="/hero-audio-illustration.webp" type="image/webp" />
                <img
                  src="/hero-audio-illustration.jpg"
                  alt="Students listening to audio lessons while commuting, walking, and before bed"
                  width={960}
                  height={720}
                  loading="eager"
                  fetchPriority="high"
                  className="w-full aspect-[4/3] object-cover"
                />
              </picture>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 sm:p-5 text-white">
                <p className="text-xs sm:text-sm font-bold flex items-center gap-1.5 text-amber-300">
                  <Headphones className="size-4" /> Listen anytime, anywhere
                </p>
                <p className="text-[11px] sm:text-xs text-slate-200 mt-0.5">
                  Commute · Walking · Bedtime{liveStats?.audioLectures ? ` · ${liveStats.audioLectures} audio lectures` : ""}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {steps.map((step) => (
                <Card
                  key={step.title}
                  className="rounded-2xl border-border/70 p-3 bg-card/90 shadow-sm flex items-start gap-2.5 min-w-0"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary mt-0.5">
                    <step.icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-xs font-bold leading-snug text-foreground">{step.title}</h2>
                    <p className="text-[11px] text-muted-foreground leading-snug mt-0.5 break-words">
                      {step.body}
                    </p>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. FOUNDER CREDIBILITY STRIP */}
      <section className="mx-auto w-full max-w-6xl px-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 sm:gap-5 p-4 sm:p-6 rounded-3xl border border-border/80 bg-card/90 shadow-xs w-full min-w-0">
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 w-full sm:w-auto">
            <div className="relative shrink-0">
              <div className="size-16 sm:size-20 rounded-full border-2 border-primary/50 p-0.5 bg-gradient-to-br from-primary to-amber-500 overflow-hidden shadow-md">
                <picture>
                  <source srcSet="/ritesh-sir.webp" type="image/webp" />
                  <img
                    src="/ritesh-sir.jpg"
                    alt="Ritesh Sir — Physics Faculty and Founder of Easy Padhai"
                    width={80}
                    height={80}
                    className="size-full object-cover object-top rounded-full bg-secondary"
                  />
                </picture>
              </div>
              <span
                className="absolute -bottom-1 -right-1 grid size-5 sm:size-6 place-items-center rounded-full bg-emerald-600 text-white shadow-sm ring-2 ring-card"
                title="Verified Educator Profile"
              >
                <ShieldCheck className="size-3 sm:size-3.5" />
              </span>
            </div>

            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-primary">
                  Academic Director
                </span>
                <Badge variant="secondary" className="text-[10px] font-bold px-2 py-0">
                  IIT Bombay, Engineering Physics (2004)
                </Badge>
              </div>
              <h2 className="font-display text-base sm:text-xl font-extrabold text-foreground">
                Guided by Ritesh Sir
              </h2>
              <p className="text-xs text-muted-foreground leading-snug">
                Ex-Resonance Kota Senior Faculty · 22 yrs teaching · 20,000+ students (200+ IITs, 1,000+ NITs) · Physics Faculty, Durrani Academy, Bhopal
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5">
                <a
                  href={SITE_CONTACT.youtubeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-red-600 dark:text-red-400 hover:underline"
                >
                  <Youtube className="size-3.5 shrink-0" />
                  <span>Physics by Ritesh (27,000+)</span>
                </a>
                <a
                  href={SITE_CONTACT.instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-pink-600 dark:text-pink-400 hover:underline"
                >
                  <Instagram className="size-3.5 shrink-0" />
                  <span>{SITE_CONTACT.instagramLabel}</span>
                </a>
                <a
                  href={SITE_CONTACT.facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <Facebook className="size-3.5 shrink-0" />
                  <span>{SITE_CONTACT.facebookLabel}</span>
                </a>
              </div>
            </div>
          </div>

          <Button
            asChild
            variant="outline"
            size="sm"
            className="rounded-full shrink-0 font-bold border-primary/40 text-primary hover:bg-primary/10 w-full sm:w-auto h-auto py-2.5 px-4 text-xs sm:text-sm text-center"
          >
            <Link to="/about">Read Full Profile</Link>
          </Button>
        </div>
      </section>

      {/* 3. EMBEDDED PREVIEW (PLAYABLE AUDIO + PLAYABLE SAMPLE MCQ + FREE/COINS) */}
      <section className="mx-auto w-full max-w-6xl px-4 space-y-6">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <Badge variant="outline" className="text-xs font-bold uppercase tracking-wider text-primary border-primary/40">
            <Sparkles className="size-3 mr-1" /> Preview before you sign up
          </Badge>
          <h2 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-foreground">
            Try a real sample lesson right here
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Listen to a 2-minute sample and answer the question below — no account needed.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {/* Card 1: Playable Sample Audio Lecture */}
          <SampleAudioPlayer />

          {/* Card 2: Playable Sample MCQ */}
          <PlayableSampleMcq testId={firstSampleTestId} />

          {/* Card 3: Free Online & Study Coins Explained (Aligned strictly with code) */}
          <Card className="rounded-3xl border-border/80 p-4 sm:p-6 bg-card/90 shadow-sm space-y-4 flex flex-col justify-between w-full min-w-0">
            <div className="space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                  <Coins className="size-3.5 shrink-0" /> Free vs Study Coins
                </span>
                <Badge variant="secondary" className="text-[10px] font-bold shrink-0">
                  No Paywall
                </Badge>
              </div>

              <div className="space-y-2.5 text-xs text-muted-foreground leading-relaxed">
                <div className="flex items-start gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-2.5">
                  <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <p className="text-foreground">
                    <strong>Online learning is free for students.</strong> No card needed. All live chapters, audio lectures, summaries, and <strong>unlimited practice tests</strong> require no payment.
                  </p>
                </div>
                <div className="flex items-start gap-2 rounded-xl bg-secondary/50 border border-border/60 p-2.5">
                  <Download className="size-4 text-primary shrink-0 mt-0.5" />
                  <p>
                    <strong className="text-foreground">Study Coins are for offline downloads only:</strong> free reward points earned by studying, spent at 10 coins per offline audio download.
                  </p>
                </div>
                <div className="flex items-start gap-2 rounded-xl bg-secondary/50 border border-border/60 p-2.5">
                  <Flame className="size-4 text-orange-500 shrink-0 mt-0.5" />
                  <p>
                    Invite a friend: both of you earn <strong className="text-foreground">+50 Study Coins</strong> after their first lesson. Even at 0 coins, everything online stays free.
                  </p>
                </div>
              </div>
            </div>

            <Link
              to="/wallet"
              className="text-xs font-bold text-primary hover:underline pt-2 border-t border-border/40 inline-flex items-center gap-1"
            >
              See how Study Coins &amp; invites work <ArrowRight className="size-3.5" />
            </Link>
          </Card>
        </div>
      </section>

      {/* 4. CURRICULUM DISCOVERY & SPOTLIGHT CHAPTERS */}
      <section className="mx-auto w-full max-w-6xl px-4 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-primary">
              Live Curriculum · {classLabel(selectedClass)}
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Start with a chapter
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Subjects and counts below reflect only chapters with published lessons.
            </p>
          </div>
          <Button asChild className="rounded-full self-start sm:self-auto text-xs font-bold gap-1.5 shadow-xs">
            <Link
              to="/learn"
              search={{ class: selectedClass }}
              onClick={() => handleSelectClass(selectedClass)}
            >
              Browse all {classChapters.length}{" "}
              {classChapters.length === 1 ? "chapter" : "chapters"} in{" "}
              {classLabel(selectedClass)}{" "}
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>

        {/* Interactive Class Selector Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 sm:p-4 rounded-3xl bg-secondary/50 border border-border/70 shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-2xl bg-primary/10 text-primary shrink-0">
              <GraduationCap className="size-4.5" />
            </div>
            <div>
              <p className="text-xs font-bold text-foreground">Select Class (9–12):</p>
              <p className="text-[11px] text-muted-foreground">
                Live subjects and sample chapters for each grade
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {coreClasses.map((cls) => {
              const isSelected = selectedClass === cls;
              return (
                <button
                  key={cls}
                  type="button"
                  onClick={() => handleSelectClass(cls)}
                  className={cn(
                    "rounded-full px-3.5 py-1.5 text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer",
                    isSelected
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-card text-muted-foreground hover:text-foreground hover:bg-muted border border-border/60",
                  )}
                >
                  <span>{classLabel(cls)}</span>
                  {isSelected && <Check className="size-3 text-primary-foreground shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Subject Cards for Selected Class */}
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
          {liveClassSubjects.map((sub) => {
            const Icon = getSubjectIcon(sub.name);
            const liveChaps = sub.chapters.filter((ch) => ch.lessonCount > 0);
            const emptyCount = sub.chapters.length - liveChaps.length;
            const audioTotal = liveChaps.reduce(
              (sum, ch) => sum + ch.lessons.filter((l) => l.hasAudio && l.kind !== "summary").length,
              0,
            );
            const chapLabel = liveChaps.length === 1 ? "Chapter" : "Chapters";
            const audioLabel = audioTotal === 1 ? "Audio" : "Audios";

            return (
              <Link
                key={sub.id}
                to="/learn"
                search={{ class: sub.class_level, subject: sub.id }}
                onClick={() => handleSelectClass(selectedClass)}
                className="group block h-full"
              >
                <Card className="rounded-3xl border-border/70 p-5 bg-card hover:border-primary/50 transition-all hover:shadow-md h-full flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex size-10 items-center justify-center rounded-2xl text-primary bg-primary/10 border border-primary/20">
                        <Icon className="size-5" />
                      </div>
                      <Badge variant="secondary" className="rounded-full font-bold text-[11px]">
                        {liveChaps.length} {chapLabel} · {audioTotal} {audioLabel}
                      </Badge>
                    </div>
                    <h3 className="font-display text-lg font-bold text-foreground group-hover:text-primary transition-colors">
                      {sub.name}
                    </h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {subjectSummary(sub.name, sub.class_level)}
                      {emptyCount > 0 ? ` (${emptyCount} more coming soon.)` : ""}
                    </p>
                  </div>
                  <div className="flex items-center text-xs font-bold text-primary gap-1 pt-2 border-t border-border/40">
                    <span>Explore {sub.name}</span>
                    <ChevronRight className="size-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </Card>
              </Link>
            );
          })}
          {comingSoonSlots.map((slot) => {
            const Icon = getSubjectIcon(slot.name);
            return (
              <Card
                key={slot.id}
                className="rounded-3xl border-dashed border-border/80 p-5 bg-muted/25 h-full flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex size-10 items-center justify-center rounded-2xl text-muted-foreground bg-secondary border border-border/60">
                      <Icon className="size-5" />
                    </div>
                    <Badge variant="outline" className="rounded-full font-semibold text-[11px] text-muted-foreground">
                      Coming Soon
                    </Badge>
                  </div>
                  <h3 className="font-display text-lg font-bold text-foreground/85">
                    {slot.name}
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {slot.description}
                  </p>
                </div>
                <div className="flex items-center text-xs font-semibold text-muted-foreground pt-2 border-t border-border/40">
                  <span>In preparation — no chapters yet</span>
                </div>
              </Card>
            );
          })}
        </div>

        {emptyClassSubjects.length > 0 && (
          <p className="text-xs text-muted-foreground px-1">
            Not yet live in {classLabel(selectedClass)}:{" "}
            <strong className="text-foreground">
              {emptyClassSubjects.map((s) => s.name).join(", ")}
            </strong>{" "}
            (no chapters uploaded yet).
          </p>
        )}

        {/* Featured Spotlight Chapters for Selected Class */}
        {spotlightChapters.length > 0 && (
          <div className="space-y-3 pt-2 w-full min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-primary shrink-0" />
                {classLabel(selectedClass)} Sample Chapters
              </span>
              <Link
                to="/learn"
                search={{ class: selectedClass }}
                onClick={() => handleSelectClass(selectedClass)}
                className="text-xs font-bold text-primary hover:underline shrink-0"
              >
                View all in {classLabel(selectedClass)} →
              </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-3 w-full min-w-0">
              {spotlightChapters.map((chapter) => {
                const Icon = getSubjectIcon(chapter.subjectCategory);
                return (
                  <Link
                    key={chapter.id}
                    to="/learn/$slug"
                    params={{ slug: chapter.slug }}
                    onClick={() => handleSelectClass(selectedClass)}
                    className="group block h-full w-full min-w-0"
                  >
                    <Card className="card-hover shadow-card h-full rounded-3xl border-border/70 p-4 sm:p-5 bg-card flex flex-col justify-between space-y-4 group-hover:border-primary/50 transition-all w-full min-w-0">
                      <div className="space-y-2.5 min-w-0">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-primary">
                            <Icon className="size-3.5 shrink-0" />
                            <span>{chapter.subjectCategory}</span>
                          </span>
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                            {classLabel(selectedClass)}
                          </span>
                        </div>

                        <h3 className="font-display text-base sm:text-lg font-bold leading-snug text-foreground group-hover:text-primary transition-colors break-words">
                          {chapter.title}
                        </h3>

                        {chapter.description && (
                          <p className="text-xs text-muted-foreground leading-relaxed break-words">
                            {cleanPlainDescription(chapter.description)}
                          </p>
                        )}
                      </div>

                      <div className="pt-2 border-t border-border/40 flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground">
                        <span className="flex items-center gap-1 text-primary font-bold shrink-0">
                          <Headphones className="size-3.5 shrink-0" />
                          {chapter.audioCount}{" "}
                          {chapter.audioCount === 1 ? "Audio" : "Audios"}
                        </span>
                        <span className="text-accent group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5 font-bold shrink-0">
                          Open Chapter <ArrowRight className="size-3 shrink-0" />
                        </span>
                      </div>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 5. PARENT-FACING TRUST SECTION */}
      <section className="mx-auto w-full max-w-6xl px-4">
        <div className="rounded-3xl border border-border/80 bg-card p-6 sm:p-10 shadow-sm space-y-6">
          <div className="space-y-2 max-w-2xl">
            <Badge variant="outline" className="text-xs font-bold uppercase tracking-wider text-primary border-primary/40">
              <ShieldCheck className="size-3.5 mr-1.5" /> For Parents
            </Badge>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Calm, transparent learning you can verify yourself
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              No fake testimonials, no countdown timers, and no surprise charges. Here are the facts about who teaches, how the daily routine works, and how to reach us.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {/* Who teaches */}
            <div className="rounded-2xl border border-border/70 bg-secondary/25 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                <Building2 className="size-4 text-primary shrink-0" />
                <span>Who teaches</span>
              </div>
              <ul className="text-xs text-muted-foreground space-y-1 leading-relaxed">
                <li><strong className="text-foreground">Ritesh Sir</strong> — IIT Bombay, Engineering Physics (2004)</li>
                <li>Resonance Kota (2005–2007): Senior Physics Faculty</li>
                <li>Resonance Bhopal Centre (2007–2010): Centre Head</li>
                <li>22 years teaching · 20,000+ students (200+ IIT, 1,000+ NIT selections)</li>
                <li>Physics Faculty, Durrani Academy, Bhopal</li>
              </ul>
            </div>

            {/* Why audio-first */}
            <div className="rounded-2xl border border-border/70 bg-secondary/25 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                <Clock className="size-4 text-primary shrink-0" />
                <span>Why audio-first works</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                A calm 15-minute daily loop — listen screen-free while walking or revising, check short notes, then take a quick quiz. Less mindless scrolling, more consistent recall in simple Hinglish.
              </p>
              <a
                href={SITE_CONTACT.youtubeUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-red-600 dark:text-red-400 hover:underline pt-1"
              >
                <Youtube className="size-3.5 shrink-0" />
                <span>YouTube: 27,000+ subscribers</span>
              </a>
            </div>

            {/* What is free & Study Coins */}
            <div className="rounded-2xl border border-border/70 bg-secondary/25 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                <Coins className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Free &amp; transparent</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Online learning is free for students. No card needed. Study Coins are only for offline downloads (10 coins/lecture).
              </p>
              <Link to="/wallet" className="text-xs font-bold text-primary hover:underline inline-block">
                Read Study Coins rules →
              </Link>
            </div>

            {/* Contact & Policies */}
            <div className="rounded-2xl border border-border/70 bg-secondary/25 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                <MessageCircle className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Direct contact &amp; safety</span>
              </div>
              <ul className="text-xs text-muted-foreground space-y-1.5 leading-relaxed">
                <li>
                  <a href={SITE_CONTACT.whatsappUrl} target="_blank" rel="noreferrer" className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
                    WhatsApp: {SITE_CONTACT.whatsappNumber}
                  </a>
                </li>
                <li>
                  <a href={`mailto:${SITE_CONTACT.email}`} className="inline-flex items-center gap-1 hover:text-primary hover:underline">
                    <Mail className="size-3 shrink-0" /> {SITE_CONTACT.email}
                  </a>
                </li>
                <li className="pt-1">
                  <Link to="/privacy" className="text-primary font-semibold hover:underline">Privacy Policy</Link>
                  {" · "}
                  <Link to="/terms" className="text-primary font-semibold hover:underline">Terms of Use</Link>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* JEE / NEET PRACTICE PORTAL (CLASS 11–12) */}
      <section className="mx-auto w-full max-w-6xl px-4">
        <div className="rounded-3xl border border-primary/30 bg-card/90 p-6 sm:p-8 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-primary">
              <FileText className="size-3.5 shrink-0" />
              Class 11–12 · Free Practice Portal
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              JEE / NEET Practice Tests — Free
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Free online practice for Class 11, 12 and dropper students: JEE Main and NEET pattern tests, chapter-wise practice, past-year papers, and clear result analysis — no payment required.
            </p>
          </div>
          <Button
            asChild
            size="lg"
            className="rounded-full font-bold px-7 h-12 text-sm shadow-glow shrink-0 w-full md:w-auto"
          >
            <a
              href="https://practice.studytube.co.in"
              target="_blank"
              rel="noreferrer"
              onClick={() => trackEvent("practice_portal_click", { source: "home" })}
            >
              Open Practice Portal
              <ArrowRight className="size-4 shrink-0 ml-1.5" />
            </a>
          </Button>
        </div>
      </section>

      {/* 6. FINAL CALL TO ACTION */}
      <section className="mx-auto w-full max-w-6xl px-4">
        <div className="rounded-3xl border border-primary/30 bg-gradient-to-r from-primary/15 via-orange-500/10 to-amber-500/15 p-6 sm:p-10 text-center space-y-4 shadow-sm w-full min-w-0">
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground max-w-xl mx-auto leading-tight">
            Ready to make Class 9–12 revision simpler?
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-lg mx-auto leading-relaxed">
            Pick your class and start listening free — no payment or card needed.
          </p>
          <div className="flex justify-center pt-1">
            <Button
              asChild
              size="lg"
              className="rounded-full shadow-glow font-bold px-7 h-12 text-sm"
            >
              <Link to="/learn" search={{}}>
                Explore Chapters Free
                <ArrowRight className="size-4 shrink-0 ml-1.5" />
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

/** Playable Sample MCQ — no signup required, keyboard accessible */
function PlayableSampleMcq({ testId }: { testId: string | null }) {
  const [selected, setSelected] = useState<number | null>(null);
  const answered = selected !== null;
  const isCorrect = selected === SAMPLE_MCQ.correctIndex;

  return (
    <Card className="rounded-3xl border-border/80 p-4 sm:p-6 bg-card/90 shadow-sm space-y-4 flex flex-col justify-between w-full min-w-0">
      <div className="space-y-3 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary uppercase tracking-wider">
            <Zap className="size-3.5 shrink-0" /> Try a Quick Question
          </span>
          <Badge className="bg-secondary text-foreground text-[10px] font-bold shrink-0">
            Interactive
          </Badge>
        </div>

        <p className="text-xs sm:text-sm font-semibold text-foreground leading-snug break-words">
          Q: {SAMPLE_MCQ.question}
        </p>

        <div className="space-y-1.5 text-xs" role="group" aria-label="Sample MCQ options">
          {SAMPLE_MCQ.options.map((opt, idx) => {
            const isPicked = selected === idx;
            const isRightOption = idx === SAMPLE_MCQ.correctIndex;
            const letter = String.fromCharCode(65 + idx);

            return (
              <button
                key={opt}
                type="button"
                aria-pressed={isPicked}
                disabled={answered}
                onClick={() => {
                  setSelected(idx);
                  trackEvent("sample_mcq_answer", { correct: idx === SAMPLE_MCQ.correctIndex });
                }}
                className={cn(
                  "w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1",
                  !answered &&
                    "border-border/70 bg-secondary/30 text-foreground hover:border-primary/60 hover:bg-primary/5 cursor-pointer",
                  answered && isRightOption &&
                    "border-emerald-500 bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 font-semibold",
                  answered && isPicked && !isRightOption &&
                    "border-destructive bg-destructive/10 text-destructive font-semibold",
                  answered && !isPicked && !isRightOption &&
                    "border-border/50 bg-secondary/20 text-muted-foreground opacity-70",
                )}
              >
                <span>
                  <strong className="mr-1.5">{letter}.</strong>
                  {opt}
                </span>
                {answered && isRightOption && (
                  <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
                )}
                {answered && isPicked && !isRightOption && (
                  <XCircle className="size-4 text-destructive shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {answered ? (
          <div
            role="status"
            aria-live="polite"
            className={cn(
              "rounded-xl border p-2.5 text-[11px] leading-relaxed space-y-1",
              isCorrect
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
                : "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200",
            )}
          >
            <p className="font-bold">
              {isCorrect ? "Correct! Well done." : "Not quite — correct answer is B."}
            </p>
            <p>
              <strong>Solution:</strong> {SAMPLE_MCQ.solution}
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            Tap an option above to check your answer and reveal the explanation.
          </p>
        )}
      </div>

      <div className="pt-2 border-t border-border/40 flex flex-wrap items-center justify-between gap-2">
        {answered && (
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3" /> Try again
          </button>
        )}
        <Link
          to={testId ? "/test/$testId" : "/learn"}
          params={testId ? ({ testId } as any) : undefined}
          search={testId ? undefined : {}}
          className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1 ml-auto"
        >
          Try a full chapter test free <ArrowRight className="size-3.5" />
        </Link>
      </div>
    </Card>
  );
}

/** 2-Minute Sample Audio Player for No-Login Preview */
function SampleAudioPlayer() {
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const MAX_SAMPLE_DURATION = 120;

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      setErrorMsg(null);
      setBuffering(true);
      audio.playbackRate = speed;
      void audio
        .play()
        .then(() => {
          setPlaying(true);
          setBuffering(false);
          trackEvent("sample_play", { lesson_kind: "audio" });
        })
        .catch(() => {
          setBuffering(false);
          setPlaying(false);
          setErrorMsg("Could not play sample audio. Tap Retry.");
        });
    }
  };

  const retryLoad = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setErrorMsg(null);
    setBuffering(true);
    audio.load();
    void audio
      .play()
      .then(() => {
        setPlaying(true);
        setBuffering(false);
      })
      .catch(() => {
        setBuffering(false);
        setErrorMsg("Still unable to load audio. Check your connection.");
      });
  };

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [speed]);

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      const cur = audioRef.current.currentTime;
      if (cur >= MAX_SAMPLE_DURATION) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        setPlaying(false);
        setCurrentTime(0);
      } else {
        setCurrentTime(cur);
      }
    }
  };

  const progressPercent = Math.min(100, (currentTime / MAX_SAMPLE_DURATION) * 100);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  return (
    <Card className="rounded-3xl border-border/80 p-4 sm:p-6 bg-card/90 shadow-sm space-y-4 flex flex-col justify-between w-full min-w-0">
      <div className="space-y-3 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary uppercase tracking-wider">
            <Headphones className="size-3.5 shrink-0" /> Sample Audio
          </span>
          <Badge variant="outline" className="text-[10px] font-semibold shrink-0">
            2 Min Preview
          </Badge>
        </div>

        <div className="min-w-0">
          <h3 className="font-display text-base font-bold text-foreground break-words">
            Exploration: Entering Science
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
            Class 9 Science · Guided by Ritesh Sir (IIT Bombay, 2004)
          </p>
        </div>

        <div className="flex items-center justify-center gap-1 h-12 bg-secondary/40 rounded-2xl p-2 px-3 overflow-hidden w-full">
          {[40, 75, 30, 90, 60, 100, 45, 80, 55, 95, 35, 85, 50, 70, 90, 40, 65, 85].map((h, i) => (
            <span
              key={i}
              className={cn(
                "w-1 rounded-full bg-primary transition-all duration-300",
                playing ? "animate-pulse" : "opacity-40",
              )}
              style={{
                height: playing ? `${Math.max(20, (h * ((i % 3) + 1)) % 100)}%` : `${h * 0.4}%`,
                animationDelay: `${i * 60}ms`,
              }}
            />
          ))}
        </div>

        {errorMsg && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-destructive/10 border border-destructive/30 px-2.5 py-1.5 text-[11px] text-destructive">
            <span>{errorMsg}</span>
            <button type="button" onClick={retryLoad} className="font-bold underline shrink-0">
              Retry
            </button>
          </div>
        )}

        <div className="space-y-1 w-full">
          <div className="h-1.5 rounded-full bg-secondary overflow-hidden w-full">
            <div
              className="h-full bg-primary rounded-full transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] text-muted-foreground font-medium">
            <span>{formatTime(currentTime)}</span>
            <span>2:00 sample</span>
          </div>
        </div>

        <audio
          ref={audioRef}
          src="/sample-lecture.mp3"
          preload="none"
          onWaiting={() => setBuffering(true)}
          onPlaying={() => setBuffering(false)}
          onCanPlay={() => setBuffering(false)}
          onError={() => {
            setBuffering(false);
            setPlaying(false);
            setErrorMsg("Sample audio failed to load. Tap Retry.");
          }}
          onTimeUpdate={handleTimeUpdate}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
          }}
        />
      </div>

      <div className="space-y-2.5 pt-2 border-t border-border/40">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <Button
            size="sm"
            onClick={togglePlay}
            className="rounded-full text-xs font-bold gap-1.5 px-3.5 shadow-sm shrink-0"
          >
            {buffering ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : playing ? (
              <Pause className="size-3.5" />
            ) : (
              <Play className="size-3.5 fill-current" />
            )}
            <span>{buffering ? "Loading…" : playing ? "Pause" : "Play 2 Min"}</span>
          </Button>

          <div className="flex items-center gap-1 bg-secondary/80 rounded-full p-0.5 shrink-0">
            {[1, 1.25, 1.5].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-bold transition-all",
                  speed === s ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>

        {/* AI Voice Disclosure at the point of listening */}
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          AI-synthesised voice from Ritesh Sir&apos;s notes, reviewed by Ritesh Sir. Spot an error?{" "}
          <a
            href={SITE_CONTACT.whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
          >
            Report on WhatsApp
          </a>
          .
        </p>
      </div>
    </Card>
  );
}

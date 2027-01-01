import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Headphones,
  PlayCircle,
  FileText,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Clock,
} from "lucide-react";
import { getFamilyCatalog, getFamilyChapter, type FamilyVideoModule } from "@/lib/family.functions";
import { VIDEO_KINDS } from "@/lib/media";
import { MarkdownRenderer, MathText } from "@/components/markdown-renderer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/family")({
  loader: () => getFamilyCatalog(),
  head: () => ({
    meta: [
      { title: "Study Room" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: FamilyPage,
});

type StepKey = "watch" | "listen" | "revise" | "practice";

function videoKindLabel(kind: string): { icon: string; label: string } {
  const match = VIDEO_KINDS.find((k) => k.id === kind);
  return match ? { icon: match.icon, label: match.label } : { icon: "🎥", label: "Video" };
}

function defaultStepForLesson(lesson: any, chapterTests: any[]): StepKey {
  if (lesson?.videos?.length > 0) return "watch";
  if (lesson?.audioProxyUrl) return "listen";
  if (lesson?.summary) return "revise";
  if ((lesson?.tests?.length ?? 0) > 0 || (chapterTests?.length ?? 0) > 0) return "practice";
  return "listen";
}

const LAST_SUBJECT_STORAGE_KEY = "easypadhai_family_last_subject";

function getChapterNumber(ch: any, fallbackIdx: number): number {
  const n = Number(ch?.order_index);
  return Number.isFinite(n) && n > 0 ? n : fallbackIdx + 1;
}

function isSummaryLesson(lesson: any): boolean {
  const kind = String(lesson?.kind ?? "").toLowerCase();
  const title = String(lesson?.title ?? "").toLowerCase();
  return kind === "summary" || title.startsWith("chapter summary");
}

function getLessonBadgeLabel(lesson: any, idx: number): string {
  if (isSummaryLesson(lesson)) return "Chapter Summary";
  const m = String(lesson?.title ?? "").match(/^L(\d+)\b/i);
  if (m) return `L${m[1]}`;
  const ord = Number(lesson?.order_index);
  return Number.isFinite(ord) && ord > 0 ? `L${ord}` : `L${idx + 1}`;
}

function FamilyPage() {
  const catalog = Route.useLoaderData();
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    () => catalog?.subjects?.[0]?.id ?? "",
  );
  const [chapterData, setChapterData] = useState<Awaited<ReturnType<typeof getFamilyChapter>> | null>(null);
  const [loadingSlug, setLoadingSlug] = useState<string | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState<StepKey>("watch");
  const [activeVideoIdx, setActiveVideoIdx] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});

  // Restore last-used subject from localStorage (fallback to first subject)
  useEffect(() => {
    if (!catalog?.subjects?.length || typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem(LAST_SUBJECT_STORAGE_KEY);
      if (saved && catalog.subjects.some((s: any) => s.id === saved)) {
        setSelectedSubjectId(saved);
      } else {
        setSelectedSubjectId((prev) =>
          prev && catalog.subjects.some((s: any) => s.id === prev)
            ? prev
            : catalog.subjects[0].id,
        );
      }
    } catch {
      // ignore storage errors
    }
  }, [catalog]);

  const handleSelectSubject = (subId: string) => {
    setSelectedSubjectId(subId);
    setChapterData(null);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(LAST_SUBJECT_STORAGE_KEY, subId);
      } catch {
        // ignore
      }
    }
  };

  const activeSubject = useMemo(() => {
    if (!catalog?.subjects?.length) return null;
    return catalog.subjects.find((s: any) => s.id === selectedSubjectId) ?? catalog.subjects[0];
  }, [catalog, selectedSubjectId]);

  const sortedChapters = useMemo(() => {
    const chs = activeSubject?.chapters ?? [];
    return [...chs].sort((a: any, b: any) => (Number(a.order_index) || 0) - (Number(b.order_index) || 0));
  }, [activeSubject]);

  // Generic not-found state (never reveals private content exists)
  if (!catalog) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center space-y-3">
        <h1 className="text-5xl font-bold text-foreground">404</h1>
        <p className="text-sm text-muted-foreground">Page not found.</p>
      </div>
    );
  }

  const openChapter = async (slug: string, subjectId?: string) => {
    if (subjectId) {
      setSelectedSubjectId(subjectId);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(LAST_SUBJECT_STORAGE_KEY, subjectId);
        } catch {
          // ignore
        }
      }
    }
    setLoadingSlug(slug);
    try {
      const data = await getFamilyChapter({ data: { slug } });
      setChapterData(data);
      const firstLesson = data?.lessons?.[0] ?? null;
      setActiveLessonId(firstLesson?.id ?? null);
      setActiveVideoIdx(0);
      setActiveStep(defaultStepForLesson(firstLesson, data?.chapterTests ?? []));
      setQuizAnswers({});
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } finally {
      setLoadingSlug(null);
    }
  };

  const selectLesson = (lesson: any) => {
    setActiveLessonId(lesson.id);
    setActiveVideoIdx(0);
    setActiveStep(defaultStepForLesson(lesson, chapterData?.chapterTests ?? []));
  };

  if (chapterData) {
    const activeLesson =
      chapterData.lessons.find((l: any) => l.id === activeLessonId) ?? chapterData.lessons[0] ?? null;
    const videos: FamilyVideoModule[] = activeLesson?.videos ?? [];
    const safeVideoIdx = Math.min(activeVideoIdx, Math.max(0, videos.length - 1));
    const currentVideo = videos[safeVideoIdx] ?? null;

    const lessonTests: any[] = activeLesson?.tests ?? [];
    const chapterTests: any[] = chapterData.chapterTests ?? [];
    const availableTests = [...lessonTests, ...chapterTests];

    const hasWatch = videos.length > 0;
    const hasListen = Boolean(activeLesson?.audioProxyUrl);
    const hasRevise = Boolean(activeLesson?.summary || activeLesson?.pdfProxyUrl);
    const hasPractice = availableTests.length > 0;

    const steps: Array<{
      key: StepKey;
      label: string;
      icon: typeof Headphones;
      available: boolean;
      badge?: string;
    }> = [
      {
        key: "watch",
        label: "Watch",
        icon: PlayCircle,
        available: hasWatch,
        badge: hasWatch ? `${videos.length}` : undefined,
      },
      {
        key: "listen",
        label: "Listen",
        icon: Headphones,
        available: hasListen,
      },
      {
        key: "revise",
        label: "Revise",
        icon: BookOpen,
        available: hasRevise,
      },
      {
        key: "practice",
        label: "Practice",
        icon: Sparkles,
        available: hasPractice,
        badge: hasPractice ? `${availableTests.reduce((s, t) => s + (t.questions?.length ?? 0), 0)}` : undefined,
      },
    ];

    const renderQuizCard = (test: any) => {
      const qs: any[] = test.questions ?? [];
      const answeredCount = qs.filter((q) => quizAnswers[q.id] !== undefined).length;
      const correctCount = qs.filter((q) => quizAnswers[q.id] === q.correct_index).length;

      return (
        <Card key={test.id} className="rounded-2xl p-4 sm:p-6 space-y-4 border-border/80">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-base text-foreground">{test.title}</h3>
              <p className="text-xs text-muted-foreground">
                In-session practice (progress is not saved in this no-login room).
              </p>
            </div>
            {answeredCount > 0 && (
              <Badge variant="secondary" className="text-xs font-bold">
                Score: {correctCount}/{answeredCount}
              </Badge>
            )}
          </div>
          {qs.map((q: any, qi: number) => {
            const chosen = quizAnswers[q.id];
            const answered = chosen !== undefined;
            return (
              <div
                key={q.id}
                className="space-y-2.5 border-t border-border/50 pt-4 first:border-t-0 first:pt-0"
              >
                <p className="text-sm sm:text-base font-semibold text-foreground leading-relaxed">
                  {qi + 1}. <MathText content={q.prompt} />
                </p>
                <div className="space-y-2">
                  {(q.options ?? []).map((opt: string, oi: number) => {
                    const isCorrect = oi === q.correct_index;
                    const isChosen = chosen === oi;
                    return (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                        className={cn(
                          "w-full text-left rounded-xl border px-3.5 py-3 text-sm flex items-center justify-between gap-2 cursor-pointer transition-colors",
                          answered && isCorrect
                            ? "border-emerald-500 bg-emerald-500/10 text-foreground"
                            : isChosen && !isCorrect
                            ? "border-destructive bg-destructive/10 text-foreground"
                            : "border-border hover:border-primary/40 bg-card",
                        )}
                      >
                        <span className="min-w-0 break-words">
                          <MathText content={opt} />
                        </span>
                        {answered && isCorrect && (
                          <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
                        )}
                        {answered && isChosen && !isCorrect && (
                          <XCircle className="size-4 text-destructive shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
                {answered && q.explanation && (
                  <div className="rounded-xl bg-secondary/40 px-3 py-2 text-xs text-muted-foreground leading-relaxed">
                    <MathText content={q.explanation} />
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      );
    };

    const chapterSubject =
      catalog.subjects.find(
        (s: any) =>
          s.id === chapterData.chapter.subject_id ||
          s.name === chapterData.chapter.subjects?.name,
      ) ?? activeSubject;

    const subjectChaptersSorted = [...(chapterSubject?.chapters ?? [])].sort(
      (a: any, b: any) => (Number(a.order_index) || 0) - (Number(b.order_index) || 0),
    );
    const currentChapterIdx = subjectChaptersSorted.findIndex(
      (c: any) => c.id === chapterData.chapter.id || c.slug === chapterData.chapter.slug,
    );
    const currentChapterNumber =
      currentChapterIdx >= 0
        ? getChapterNumber(subjectChaptersSorted[currentChapterIdx], currentChapterIdx)
        : Number(chapterData.chapter.order_index) || 1;
    const prevChapter = currentChapterIdx > 0 ? subjectChaptersSorted[currentChapterIdx - 1] : null;
    const nextChapter =
      currentChapterIdx >= 0 && currentChapterIdx < subjectChaptersSorted.length - 1
        ? subjectChaptersSorted[currentChapterIdx + 1]
        : null;

    return (
      <div className="mx-auto w-full max-w-4xl px-3.5 sm:px-6 py-6 sm:py-8 space-y-6 overflow-x-hidden">
        {/* Breadcrumb: Study Room > Subject > Chapter N */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm font-semibold text-muted-foreground min-w-0"
          >
            <button
              type="button"
              onClick={() => setChapterData(null)}
              className="hover:text-primary transition-colors cursor-pointer whitespace-nowrap"
            >
              Study Room
            </button>
            <ChevronRight className="size-3.5 shrink-0 opacity-60" />
            <button
              type="button"
              onClick={() => {
                if (chapterSubject?.id) handleSelectSubject(chapterSubject.id);
                else setChapterData(null);
              }}
              className="hover:text-primary transition-colors cursor-pointer whitespace-nowrap"
            >
              {chapterData.chapter.subjects?.name ?? chapterSubject?.name ?? "Subject"}
            </button>
            <ChevronRight className="size-3.5 shrink-0 opacity-60" />
            <span className="text-foreground font-bold whitespace-nowrap">
              Chapter {currentChapterNumber}
            </span>
          </nav>
          <Badge variant="secondary" className="text-xs shrink-0">
            Family Study Room
          </Badge>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="rounded-full text-[11px] font-bold px-2.5 py-0.5">
              Chapter {currentChapterNumber}
            </Badge>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              Class {chapterData.chapter.subjects?.class_level} · {chapterData.chapter.subjects?.name}
            </p>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground leading-tight">
            {chapterData.chapter.title}
          </h1>
        </div>

        {/* Lesson Selector */}
        {chapterData.lessons.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Choose a Lesson ({chapterData.lessons.length})
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {chapterData.lessons.map((l: any, idx: number) => {
                const isSelected = activeLesson?.id === l.id;
                const vCount = l.videos?.length ?? 0;
                const summaryItem = isSummaryLesson(l);
                const badgeLabel = getLessonBadgeLabel(l, idx);
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => selectLesson(l)}
                    className={cn(
                      "text-left rounded-2xl border p-3.5 transition-all cursor-pointer space-y-1.5 min-w-0",
                      isSelected
                        ? "border-primary bg-primary/10 shadow-sm ring-1 ring-primary/30"
                        : "border-border/80 bg-card hover:border-primary/40",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide shrink-0",
                          summaryItem
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : isSelected
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary text-foreground",
                        )}
                      >
                        {badgeLabel}
                      </span>
                    </div>
                    <p
                      className={cn(
                        "text-xs sm:text-sm font-bold leading-snug line-clamp-2",
                        isSelected ? "text-primary" : "text-foreground",
                      )}
                    >
                      {l.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-muted-foreground">
                      {vCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-foreground">
                          <PlayCircle className="size-3 text-primary" /> {vCount} {vCount === 1 ? "Video" : "Videos"}
                        </span>
                      )}
                      {l.audioProxyUrl && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-foreground">
                          <Headphones className="size-3 text-primary" /> Audio
                        </span>
                      )}
                      {l.summary && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-foreground">
                          <BookOpen className="size-3 text-primary" /> Notes
                        </span>
                      )}
                      {(l.tests?.length ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-foreground">
                          <Sparkles className="size-3 text-primary" /> Quiz
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Watch -> Listen -> Revise -> Practice Stepper */}
        {activeLesson ? (
          <div className="space-y-4 min-w-0">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-2xl bg-secondary/60 p-1.5">
              {steps.map((s) => {
                const isActive = activeStep === s.key;
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setActiveStep(s.key)}
                    className={cn(
                      "flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer",
                      isActive
                        ? "bg-card text-foreground shadow-sm ring-1 ring-primary/30"
                        : s.available
                        ? "text-muted-foreground hover:text-foreground hover:bg-card/50"
                        : "text-muted-foreground/60 hover:text-muted-foreground",
                    )}
                  >
                    <s.icon className={cn("size-4 shrink-0", isActive && "text-primary")} />
                    <span>{s.label}</span>
                    {s.badge && (
                      <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                        {s.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* 1. WATCH — Video Modules */}
            {activeStep === "watch" && (
              hasWatch && currentVideo ? (
                <Card className="rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4 border-primary/25 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                      <PlayCircle className="size-4" /> Watch ({videos.length} {videos.length === 1 ? "Video" : "Videos"})
                    </div>
                    {currentVideo.duration && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                        <Clock className="size-3.5" /> {currentVideo.duration}
                      </span>
                    )}
                  </div>

                  {/* Module selector when lesson has multiple videos */}
                  {videos.length > 1 && (
                    <div className="flex flex-wrap gap-2">
                      {videos.map((v, idx) => {
                        const meta = videoKindLabel(v.kind);
                        const selected = idx === safeVideoIdx;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setActiveVideoIdx(idx)}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-all cursor-pointer",
                              selected
                                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                                : "border-border bg-background text-foreground hover:border-primary/50",
                            )}
                          >
                            <span>{meta.icon}</span>
                            <span>{v.title}</span>
                            {v.duration && (
                              <span
                                className={cn(
                                  "rounded-full px-1.5 py-0.5 text-[10px]",
                                  selected
                                    ? "bg-primary-foreground/20 text-primary-foreground"
                                    : "bg-secondary text-muted-foreground",
                                )}
                              >
                                {v.duration}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Active Video Player */}
                  <div className="space-y-2">
                    <p className="text-sm font-bold text-foreground">
                      {videoKindLabel(currentVideo.kind).icon} {currentVideo.title}
                      {videos.length > 1 && (
                        <span className="ml-2 text-xs font-medium text-muted-foreground">
                          (Video {safeVideoIdx + 1} of {videos.length})
                        </span>
                      )}
                    </p>
                    <div className="aspect-video w-full overflow-hidden rounded-2xl border border-border/80 bg-black">
                      {currentVideo.mode === "iframe" ? (
                        <iframe
                          key={currentVideo.embedSrc}
                          src={currentVideo.embedSrc}
                          title={currentVideo.title}
                          className="h-full w-full"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          allowFullScreen
                          loading="lazy"
                        />
                      ) : (
                        <video
                          key={currentVideo.embedSrc}
                          controls
                          preload="metadata"
                          src={currentVideo.embedSrc}
                          className="h-full w-full"
                        />
                      )}
                    </div>
                  </div>
                </Card>
              ) : (
                <Card className="rounded-2xl border-dashed p-8 text-center space-y-1.5">
                  <PlayCircle className="size-8 text-muted-foreground mx-auto" />
                  <p className="text-sm font-bold text-foreground">Video coming soon</p>
                  <p className="text-xs text-muted-foreground">
                    No video has been added for this lesson yet. Try Listen to play the audio lecture!
                  </p>
                </Card>
              )
            )}

            {/* 2. LISTEN — Private Cookie-Gated Audio Proxy */}
            {activeStep === "listen" && (
              hasListen ? (
                <Card className="rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3 border-primary/25">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                      <Headphones className="size-4" /> Listen
                    </div>
                    {activeLesson.duration_minutes ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                        <Clock className="size-3.5" /> ~{activeLesson.duration_minutes} min
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm font-bold text-foreground">{activeLesson.title}</p>
                  <audio
                    key={activeLesson.audioProxyUrl}
                    controls
                    preload="metadata"
                    src={activeLesson.audioProxyUrl}
                    className="w-full"
                  />
                </Card>
              ) : (
                <Card className="rounded-2xl border-dashed p-8 text-center space-y-1.5">
                  <Headphones className="size-8 text-muted-foreground mx-auto" />
                  <p className="text-sm font-bold text-foreground">Audio coming soon</p>
                  <p className="text-xs text-muted-foreground">
                    No audio lecture has been uploaded for this lesson yet.
                  </p>
                </Card>
              )
            )}

            {/* 3. REVISE — Summary / Notes & PDF */}
            {activeStep === "revise" && (
              hasRevise ? (
                <div className="space-y-4">
                  {activeLesson.summary && (
                    <Card className="rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                        <BookOpen className="size-4" /> Revise Summary
                      </div>
                      <MarkdownRenderer content={activeLesson.summary} />
                    </Card>
                  )}
                  {activeLesson.pdfProxyUrl && (
                    <Card className="rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <FileText className="size-5 text-primary shrink-0" />
                        <div>
                          <p className="text-sm font-bold text-foreground">Study Notes (PDF)</p>
                          <p className="text-xs text-muted-foreground">Attached learning material for this lesson.</p>
                        </div>
                      </div>
                      <Button asChild size="sm" variant="outline" className="rounded-full gap-1.5 shrink-0">
                        <a href={activeLesson.pdfProxyUrl} target="_blank" rel="noreferrer">
                          <ExternalLink className="size-3.5" /> Open PDF
                        </a>
                      </Button>
                    </Card>
                  )}
                </div>
              ) : (
                <Card className="rounded-2xl border-dashed p-8 text-center space-y-1.5">
                  <BookOpen className="size-8 text-muted-foreground mx-auto" />
                  <p className="text-sm font-bold text-foreground">Summary &amp; notes coming soon</p>
                  <p className="text-xs text-muted-foreground">
                    When notes or a PDF are added in Studio, they will appear here automatically.
                  </p>
                </Card>
              )
            )}

            {/* 4. PRACTICE — In-Session Quizzes (No Login Needed) */}
            {activeStep === "practice" && (
              hasPractice ? (
                <div className="space-y-4">
                  {availableTests.map(renderQuizCard)}
                </div>
              ) : (
                <Card className="rounded-2xl border-dashed p-8 text-center space-y-1.5">
                  <Sparkles className="size-8 text-muted-foreground mx-auto" />
                  <p className="text-sm font-bold text-foreground">Practice quiz coming soon</p>
                  <p className="text-xs text-muted-foreground">
                    When a quiz is published in Studio for this lesson or chapter, it will appear here automatically.
                  </p>
                </Card>
              )
            )}
          </div>
        ) : (
          <Card className="rounded-2xl p-8 text-center text-sm text-muted-foreground">
            Lessons coming soon.
          </Card>
        )}

        {/* Prev / Next Chapter Navigation within the same subject */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-border/60">
          <Button
            type="button"
            variant="outline"
            className="rounded-full gap-2 justify-start sm:justify-center"
            disabled={!prevChapter || !prevChapter.hasAnyContent || loadingSlug === prevChapter?.slug}
            onClick={() => prevChapter && void openChapter(prevChapter.slug, chapterSubject?.id)}
          >
            <ArrowLeft className="size-4 shrink-0" />
            <span className="truncate">
              {prevChapter ? `Pichla Chapter (${prevChapter.order_index ?? currentChapterNumber - 1})` : "Pichla Chapter"}
            </span>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="rounded-full gap-2 justify-end sm:justify-center"
            disabled={!nextChapter || !nextChapter.hasAnyContent || loadingSlug === nextChapter?.slug}
            onClick={() => nextChapter && void openChapter(nextChapter.slug, chapterSubject?.id)}
          >
            <span className="truncate">
              {nextChapter ? `Agla Chapter (${nextChapter.order_index ?? currentChapterNumber + 1})` : "Agla Chapter"}
            </span>
            <ArrowRight className="size-4 shrink-0" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-3.5 sm:px-6 py-8 sm:py-12 space-y-6 overflow-x-hidden">
      <div className="space-y-1.5">
        <Badge variant="secondary" className="text-xs">
          Private Family Access
        </Badge>
        <h1 className="font-display text-3xl font-extrabold text-foreground">
          Study Room
        </h1>
        <p className="text-sm text-muted-foreground">
          Watch videos, listen to audio lectures, revise notes, and practice quizzes — no login required.
        </p>
      </div>

      {catalog.subjects.length === 0 ? (
        <Card className="rounded-2xl p-8 text-center text-sm text-muted-foreground">
          No chapters available yet.
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Sticky Subject Tabs (horizontal scroll on mobile) */}
          <div className="sticky top-0 z-20 -mx-3.5 sm:-mx-6 px-3.5 sm:px-6 py-3 bg-background/95 backdrop-blur-sm border-b border-border/60">
            <div
              role="tablist"
              aria-label="Subjects"
              className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {catalog.subjects.map((sub: any) => {
                const isSelected = activeSubject?.id === sub.id;
                const count = sub.chapters?.length ?? 0;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleSelectSubject(sub.id)}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer",
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground shadow-sm"
                        : "border-border/80 bg-card text-foreground hover:border-primary/40",
                    )}
                  >
                    <BookOpen className="size-3.5 shrink-0" />
                    <span>
                      {sub.name} · {count} {count === 1 ? "chapter" : "chapters"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Subject Chapter Cards */}
          {activeSubject && (
            <div className="space-y-3">
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <BookOpen className="size-4 text-primary" />
                Class {activeSubject.class_level} · {activeSubject.name}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {sortedChapters.map((ch: any, idx: number) => {
                  const chNum = getChapterNumber(ch, idx);
                  return (
                    <Card
                      key={ch.id}
                      className="rounded-2xl p-5 flex flex-col justify-between gap-4 border-border/80"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge
                            variant="secondary"
                            className="rounded-full text-[11px] font-bold px-2.5 py-0.5 text-primary bg-primary/10 border border-primary/20"
                          >
                            Chapter {chNum}
                          </Badge>
                        </div>
                        <h3 className="font-bold text-foreground">{ch.title}</h3>
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {ch.hasAnyContent
                            ? ch.description || "Explore videos, audio, notes, and practice quizzes."
                            : "Lessons coming soon."}
                        </p>
                        {ch.hasAnyContent && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10px] font-semibold">
                            {ch.lessonCount > 0 && (
                              <span className="rounded-full bg-secondary px-2 py-0.5 text-foreground">
                                {ch.lessonCount} {ch.lessonCount === 1 ? "Lesson" : "Lessons"}
                              </span>
                            )}
                            {ch.videoCount > 0 && (
                              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-primary">
                                {ch.videoCount} {ch.videoCount === 1 ? "Video" : "Videos"}
                              </span>
                            )}
                            {ch.audioCount > 0 && (
                              <span className="rounded-full bg-secondary px-2 py-0.5 text-foreground">
                                {ch.audioCount} {ch.audioCount === 1 ? "Audio" : "Audios"}
                              </span>
                            )}
                            {ch.summaryCount > 0 && (
                              <span className="rounded-full bg-secondary px-2 py-0.5 text-foreground">
                                Notes
                              </span>
                            )}
                            {ch.quizCount > 0 && (
                              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                                {ch.quizCount} {ch.quizCount === 1 ? "Quiz" : "Quizzes"}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="rounded-full"
                        disabled={!ch.hasAnyContent || loadingSlug === ch.slug}
                        onClick={() => void openChapter(ch.slug, activeSubject.id)}
                      >
                        {loadingSlug === ch.slug
                          ? "Opening…"
                          : !ch.hasAnyContent
                          ? "Lessons coming soon"
                          : "Open Chapter"}
                      </Button>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

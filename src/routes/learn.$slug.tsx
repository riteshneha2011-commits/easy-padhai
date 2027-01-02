import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  Circle,
  Coins,
  Gift,
  FileText,
  Headphones,
  Lock,
  PlayCircle,
  Sparkles,
  Unlock,
  ArrowDownToLine,
  Check,
  Download,
  Trash2,
  WifiOff,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Layers,
  Clock,
  Calendar,
  Loader2,
  Edit3,
  Share2,
} from "lucide-react";
import { ShareLectureDialog } from "@/components/share-lecture-dialog";
import {
  canGuestPlaySharedLesson,
  recordGuestSharedLesson,
  getGuestSharedQuota,
} from "@/lib/guest-shared";
import { formatScheduleDate, isScheduleInFuture } from "@/lib/schedule";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { getChapter, getCatalog } from "@/lib/content.functions";
import { saveLastStudy } from "@/lib/last-study";
import { useAudioPlayer } from "@/hooks/use-audio-player";
import { completeLesson, getChapterProgress } from "@/lib/learn.functions";
import { listLessonBookmarks, toggleLessonBookmark } from "@/lib/revision.functions";
import { getLessonAccess, getPublicLessonAccess, unlockLesson, getChapterUnlocks, redeemCoinsForOffline } from "@/lib/credits.functions";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import { useStudyHeartbeat } from "@/hooks/use-study-heartbeat";
import { CREDIT_REWARDS } from "@/lib/credits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { MediaPlayer } from "@/components/media-player";
import { downloadLessonForOffline, isLessonOffline, removeOfflineLesson, cacheChapterMeta } from "@/lib/offline-storage";

import { VictoryModal } from "@/components/victory-modal";
import { StudyCelebrationModal } from "@/components/study-celebration-modal";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { soundFx } from "@/lib/sound-effects";
import { cn } from "@/lib/utils";
import { classLabel, DEFAULT_CLASS_LEVEL } from "@/lib/classes";
import { cleanPlainDescription } from "@/lib/coming-soon-subjects";
import { trackEvent } from "@/lib/analytics";
import { Badge } from "@/components/ui/badge";
import { getPodcastMode, setPodcastModeStorage } from "@/lib/podcast";
import { warmNextLessonAudio, cancelPodcastPreload } from "@/lib/podcast-preload";



type Lesson = {
  id: string;
  chapter_id: string;
  title: string;
  kind: string;
  summary: string | null;
  duration_minutes: number | null;
  duration_seconds?: number | null;
  order_index: number;
  hasAudio: boolean;
  hasVideo: boolean;
  hasPdf: boolean;
  isFree: boolean;
  scheduled_at?: string | null;
  isScheduled?: boolean;
  test?: { id: string; title: string; duration_minutes: number | null; questionCount?: number } | null;
};


export const Route = createFileRoute("/learn/$slug")({
  validateSearch: (search: Record<string, unknown>) => ({
    lesson: (search.lesson as string) || undefined,
    tab: (search.tab as string) || undefined,
    autoplay: search.autoplay === "true" || search.autoplay === true ? "true" : undefined,
    shared: search.shared === "1" || search.shared === "true" || search.shared === true ? "1" : undefined,
    ref: (search.ref as string) || undefined,
  }),
  loader: async ({ params }) => {
    const data = await getChapter({ data: { slug: params.slug } });
    if (!data) throw notFound();
    return data;
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return { meta: [{ title: "Chapter not found — Easy Padhai" }, { name: "robots", content: "noindex" }] };
    }
    const subMeta = (loaderData.chapter as { subjects?: { class_level?: number; name?: string } | null }).subjects;
    const chapterClass = subMeta?.class_level;
    const subjectName = subMeta?.name;
    const title = `${loaderData.chapter.title} — ${classLabel(chapterClass ?? DEFAULT_CLASS_LEVEL)}${subjectName ? ` ${subjectName}` : ""} | Easy Padhai`;
    const rawDesc =
      loaderData.chapter.description ??
      `Listen, revise and practice ${loaderData.chapter.title} in simple Hinglish on Easy Padhai.`;
    const description = cleanPlainDescription(rawDesc);
    const ogImage = "https://ep.studytube.co.in/og-easy-padhai.png";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:image", content: ogImage },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: ogImage },
      ],
    };
  },
  component: ChapterPage,
});

const KIND_META: Record<string, { icon: typeof Headphones; label: string }> = {
  audio: { icon: Headphones, label: "Audio lecture" },
  video: { icon: PlayCircle, label: "Video lecture" },
  summary: { icon: BookOpen, label: "Quick summary" },
  pdf: { icon: FileText, label: "PDF notes" },
};

function ChapterPage() {
  const { chapter, lessons, test, siblingChapters = [] } = Route.useLoaderData() as any;
  const routeSearch = Route.useSearch();
  const { user, profile, isStaff, refresh, addCreditsAndXp } = useAuth();
  const audioPlayer = useAudioPlayer();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const catalogQuery = useQuery({
    queryKey: ["catalog"],
    queryFn: () => getCatalog(),
    staleTime: 60_000,
  });
  const classLevelForChapter = chapter.subjects?.class_level ?? DEFAULT_CLASS_LEVEL;
  // Nit 5: Immediately sync stored active class to the opened chapter's class so header pill never lags
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (classLevelForChapter < 9 || classLevelForChapter > 12) return;
    try {
      const current = localStorage.getItem("easy-padhai-active-class");
      if (current !== String(classLevelForChapter)) {
        localStorage.setItem("easy-padhai-active-class", String(classLevelForChapter));
        window.dispatchEvent(new Event("easy-padhai-class-changed"));
      }
    } catch {}
  }, [classLevelForChapter]);
  const classSubjectsForDrawer = (catalogQuery.data ?? []).filter(
    (s) => s.class_level === classLevelForChapter && (s.chapters?.length ?? 0) > 0,
  );
  const [drawerSubjectId, setDrawerSubjectId] = useState<string>(chapter.subject_id);
  useEffect(() => {
    setDrawerSubjectId(chapter.subject_id);
  }, [chapter.subject_id]);
  const drawerSelectedSubject =
    classSubjectsForDrawer.find((s) => s.id === drawerSubjectId) ?? null;
  const [activeId, setActiveId] = useState<string | null>(lessons[0]?.id ?? null);
  const [showFullDesc, setShowFullDesc] = useState(false);
  const [victoryOpen, setVictoryOpen] = useState(false);
  const [victoryXp, setVictoryXp] = useState(10);
  const [victoryCredits, setVictoryCredits] = useState(10);

  // Screen-free continuous Podcast Mode state
  const [isPodcastMode, setIsPodcastMode] = useState<boolean>(() => getPodcastMode());
  const [isAutoplay, setIsAutoplay] = useState(false);

  // Tracks whether the next lesson change was triggered by handleEnded (podcast continuation)
  // vs a fresh page load. Only set to true by onNextTrack/onPrevTrack handlers.
  const [playbackContinuation, setPlaybackContinuation] = useState(false);

  const handleTogglePodcastMode = (enabled: boolean) => {
    setIsPodcastMode(enabled);
    setPodcastModeStorage(enabled);
  };

  // Restore active lesson from URL or localStorage safely after client hydration
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const isAutoplayParam = searchParams.get("autoplay") === "true";

      // If arriving from previous chapter in autoplay/podcast mode, start from the first lecture:
      if (isAutoplayParam && lessons.length > 0) {
        setIsAutoplay(true);
        setActiveId(lessons[0].id);
        const url = new URL(window.location.href);
        url.searchParams.delete("autoplay");
        window.history.replaceState({}, "", url.toString());
        return;
      }

      const urlLesson = searchParams.get("lesson");
      if (urlLesson && lessons.some((l: Lesson) => l.id === urlLesson)) {
        setActiveId(urlLesson);
        return;
      }

      const saved = localStorage.getItem(`easypadhai_last_lesson_${chapter.id}`);
      if (saved && lessons.some((l: Lesson) => l.id === saved)) {
        setActiveId(saved);
        return;
      }

      // Default to first lesson of this chapter
      if (lessons.length > 0 && (!activeId || !lessons.some((l: Lesson) => l.id === activeId))) {
        setActiveId(lessons[0].id);
      }
    } catch (err) {
      console.warn("[Learn] Error reading initial lesson position:", err);
    }
  }, [chapter?.id, lessons]);

  // Reset continuation flag after 25s (safe for slow mobile networks resolving next lesson URL)
  useEffect(() => {
    if (playbackContinuation) {
      const timer = setTimeout(() => {
        setPlaybackContinuation(false);
      }, 25_000);
      return () => clearTimeout(timer);
    }
  }, [activeId, playbackContinuation]);

  // Persistent sidebar collapsed state (initialized cleanly to false for SSR matching)
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("easypadhai_learn_sidebar_collapsed") === "true";
      if (saved) setSidebarCollapsed(true);
    }
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("easypadhai_learn_sidebar_collapsed", String(next));
      }
      return next;
    });
  };

  // Sync active lesson to localStorage and unified global last study record
  useEffect(() => {
    if (typeof window !== "undefined" && activeId && chapter) {
      const currentLesson = lessons.find((l: Lesson) => l.id === activeId);
      const classLevel = chapter.subjects?.class_level ?? DEFAULT_CLASS_LEVEL;
      try {
        localStorage.setItem(`easypadhai_active_subject_${classLevel}`, chapter.subject_id);
        localStorage.setItem(`easypadhai_active_chapter_${chapter.subject_id}`, chapter.id);
        localStorage.setItem(`easypadhai_last_lesson_${chapter.id}`, activeId);
        saveLastStudy({
          userId: user?.id ?? null,
          slug: chapter.slug,
          chapterId: chapter.id,
          chapterTitle: chapter.title,
          subjectId: chapter.subject_id,
          subjectName: chapter.subjects?.name ?? "",
          classLevel,
          lessonId: activeId,
          lessonTitle: currentLesson?.title ?? "",
          updatedAt: Date.now(),
        });
      } catch (err) {
        console.warn("[Learn] Error storing last study state:", err);
      }
    }
  }, [activeId, chapter, lessons, user?.id]);

  useEffect(() => {
    if (chapter && lessons.length > 0) {
      void cacheChapterMeta({
        id: chapter.id,
        slug: chapter.slug,
        title: chapter.title,
        description: chapter.description ?? "",
        subject_id: chapter.subject_id,
        subject_name: chapter.subjects?.name ?? "",
        class_level: chapter.subjects?.class_level ?? 0,
        lessons: lessons.map((l: Lesson) => ({
          id: l.id,
          chapter_id: l.chapter_id,
          title: l.title,
          kind: l.kind,
          summary: l.summary,
          duration_minutes: l.duration_minutes,
          order_index: l.order_index,
          isFree: l.isFree,
        })),
      });
    }
  }, [chapter, lessons]);

  const progressQuery = useQuery({
    queryKey: ["chapter-progress", chapter.id, user?.id],
    queryFn: () => getChapterProgress({ data: { chapterId: chapter.id } }),
    enabled: Boolean(user),
  });

  const chapterUnlocksQuery = useQuery({
    queryKey: ["chapter-unlocks", chapter.id, user?.id],
    queryFn: () => getChapterUnlocks({ data: { chapterId: chapter.id } }),
    enabled: Boolean(user),
  });

  const unlockedLessonIds = new Set(chapterUnlocksQuery.data ?? []);
  const done = new Set(progressQuery.data ?? []);
  const percent = lessons.length ? Math.round((done.size / lessons.length) * 100) : 0;

  const activeIndex = lessons.findIndex((l: Lesson) => l.id === activeId);
  const prevLesson = activeIndex > 0 ? lessons[activeIndex - 1] : null;
  const nextLesson = activeIndex >= 0 && activeIndex < lessons.length - 1 ? lessons[activeIndex + 1] : null;
  const currentChapterIndex = siblingChapters.findIndex((sc: any) => sc.id === chapter.id);
  const nextChapter =
    currentChapterIndex >= 0 && currentChapterIndex < siblingChapters.length - 1
      ? siblingChapters[currentChapterIndex + 1]
      : null;

  // In continuous podcast mode: find the next chapter that HAS audio lectures (ignore non-audio chapters)
  const nextAudioChapter =
    currentChapterIndex >= 0
      ? siblingChapters.slice(currentChapterIndex + 1).find((sc: any) => sc.hasAudio)
      : null;

  const targetNextChapter = nextAudioChapter || nextChapter;

  const handleAdvanceToNextChapter = (nextChap: any) => {
    toast.info(`Chapter completed. Moving to next chapter: "${nextChap.title}"`, {
      duration: 3500,
    });

    // Keep lock screen notification active with chapter transition info:
    if (typeof window !== "undefined" && "mediaSession" in navigator) {
      try {
        const origin = window.location.origin;
        navigator.mediaSession.metadata = new MediaMetadata({
          title: `▶ Next: ${nextChap.title}`,
          artist: "Moving to next chapter...",
          album: "Easy Padhai",
          artwork: [
            { src: `${origin}/easy-padhai-mark.png`, sizes: "96x96", type: "image/png" },
            { src: `${origin}/apple-touch-icon.png`, sizes: "180x180", type: "image/png" },
            { src: `${origin}/favicon.png`, sizes: "192x192", type: "image/png" },
            { src: `${origin}/easy-padhai-mark.png`, sizes: "512x512", type: "image/png" },
          ],
        });
      } catch {}
    }

    setPlaybackContinuation(true);
    soundFx.playChapterTransition(nextChap.title, () => {
      void navigate({
        to: "/learn/$slug",
        params: { slug: nextChap.slug },
        search: { autoplay: "true" } as any,
      });
    });
  };

  const handleSelectLesson = (lessonId: string, continuation = false) => {
    soundFx.cancelAnnouncement("selectLesson");
    cancelPodcastPreload(lessonId);
    const shouldContinue = continuation || audioPlayer.isPlaying;
    setPlaybackContinuation(shouldContinue);
    setActiveId(lessonId);
    soundFx.playClick();

    if (typeof window !== "undefined") {
      try {
        const classLevel = chapter.subjects?.class_level ?? DEFAULT_CLASS_LEVEL;
        localStorage.setItem(`easypadhai_active_subject_${classLevel}`, chapter.subject_id);
        localStorage.setItem(`easypadhai_active_chapter_${chapter.subject_id}`, chapter.id);
        localStorage.setItem(`easypadhai_last_lesson_${chapter.id}`, lessonId);
        const targetLesson = lessons.find((l: Lesson) => l.id === lessonId);
        saveLastStudy({
          userId: user?.id ?? null,
          slug: chapter.slug,
          chapterId: chapter.id,
          chapterTitle: chapter.title,
          subjectId: chapter.subject_id,
          subjectName: chapter.subjects?.name ?? "",
          classLevel,
          lessonId,
          lessonTitle: targetLesson?.title ?? "",
          updatedAt: Date.now(),
        });

        // Update URL query string without full page reload
        const url = new URL(window.location.href);
        url.searchParams.set("lesson", lessonId);
        window.history.replaceState({}, "", url.toString());
      } catch (err) {
        console.warn("[Learn] Error updating selected lesson in storage:", err);
      }
    }

    // Auto-hide sidebar so user gets 100% full-screen focus on the lesson
    setSidebarCollapsed(true);
    setMobileDrawerOpen(false);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("easypadhai_learn_sidebar_collapsed", "true");
      } catch {}
    }

    const playerEl = document.getElementById("lesson-player");
    if (playerEl) {
      playerEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handlePlayNext = () => {
    setVictoryOpen(false);
    if (nextLesson) {
      handleSelectLesson(nextLesson.id);
    } else if (test) {
      void navigate({ to: "/test/$testId", params: { testId: test.id } });
    } else if (nextChapter) {
      void navigate({ to: "/learn/$slug", params: { slug: nextChapter.slug } });
    } else {
      void navigate({
        to: "/learn",
        search: { subject: chapter.subject_id, chapter: chapter.id } as any,
      });
    }
  };

  const complete = useMutation({
    mutationFn: (lessonId: string) => completeLesson({ data: { lessonId } }),
    onSuccess: (result) => {
      progressQuery.refetch();
      if (result.alreadyDone) {
        toast("Already completed ✓");
      } else {
        const awardedCredits = result.credits || 10;
        const awardedXp = result.xp || 10;

        // 1. Instantly update profile state in real-time (header & UI reflect immediately)
        addCreditsAndXp(awardedCredits, awardedXp);

        // 2. Optimistically update TanStack Query wallet cache
        queryClient.setQueriesData({ queryKey: ["wallet"] }, (old: any) => {
          if (!old) return old;
          return {
            ...old,
            credits: (old.credits ?? 0) + awardedCredits,
            totalXp: (old.totalXp ?? 0) + awardedXp,
          };
        });

        soundFx.playSuccess();
        setVictoryXp(awardedXp);
        setVictoryCredits(awardedCredits);
        setVictoryOpen(true);
      }

      void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      void queryClient.invalidateQueries({ queryKey: ["my-profile"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
      void refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const unlock = useMutation({
    mutationFn: (lessonId: string) => unlockLesson({ data: { lessonId } }),
    onMutate: async (lessonId: string) => {
      // 1. Cancel outgoing queries
      await queryClient.cancelQueries({ queryKey: ["chapter-unlocks", chapter.id, user?.id] });
      await queryClient.cancelQueries({ queryKey: ["wallet"] });

      // 2. Snapshot previous values
      const prevUnlocks = queryClient.getQueryData<string[]>(["chapter-unlocks", chapter.id, user?.id]);
      const prevWallet = queryClient.getQueryData<any>(["wallet"]);

      // 3. Optimistically mark as unlocked in chapter-unlocks cache
      queryClient.setQueryData<string[]>(["chapter-unlocks", chapter.id, user?.id], (old) => {
        const set = new Set(old ?? []);
        set.add(lessonId);
        return Array.from(set);
      });

      // 4. Optimistically deduct credits
      queryClient.setQueriesData({ queryKey: ["wallet"] }, (old: any) => {
        if (!old) return old;
        return {
          ...old,
          credits: Math.max(0, (old.credits ?? 0) - 10),
        };
      });

      return { prevUnlocks, prevWallet };
    },
    onSuccess: (access, lessonId) => {
      // Immediately cache fresh access data for zero-delay player display
      queryClient.setQueryData(["lesson-access", lessonId, user?.id], access);
      void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      void queryClient.invalidateQueries({ queryKey: ["chapter-unlocks"] });
      void refresh();
      if (!isPodcastMode) {
        soundFx.playSuccess();
        toast.success(`Unlocked! −${access.cost} credits · yours forever`);
      }
    },
    onError: (error: Error, _lessonId, context) => {
      if (context?.prevUnlocks) {
        queryClient.setQueryData(["chapter-unlocks", chapter.id, user?.id], context.prevUnlocks);
      }
      if (context?.prevWallet) {
        queryClient.setQueryData(["wallet"], context.prevWallet);
      }
      toast.error(error.message);
    },
  });

  // Pre-unlock the next lesson in Podcast Mode so track transitions are instantaneous without autoplay blocks
  const preUnlockedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!isPodcastMode || !user || isStaff || !nextLesson) return;
    if (nextLesson.isFree || unlockedLessonIds.has(nextLesson.id) || preUnlockedRef.current.has(nextLesson.id)) return;
    const balance = profile?.credits ?? 0;
    if (balance >= 10 && !unlock.isPending) {
      preUnlockedRef.current.add(nextLesson.id);
      unlock.mutate(nextLesson.id);
    }
  }, [isPodcastMode, user, isStaff, nextLesson, unlockedLessonIds, profile?.credits, unlock]);

  const active = lessons.find((l: Lesson) => l.id === activeId) ?? lessons[0] ?? null;

  const renderDrawerSubjectTabs = () => {
    if (classSubjectsForDrawer.length <= 1) return null;
    return (
      <div className="space-y-1.5">
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
          Switch Subject (Class {classLevelForChapter})
        </span>
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar gap-1.5 pb-0.5">
          {classSubjectsForDrawer.map((sub) => {
            const isSel = drawerSubjectId === sub.id;
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => setDrawerSubjectId(sub.id)}
                className={cn(
                  "shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all min-h-[30px]",
                  isSel
                    ? "bg-primary text-primary-foreground border-primary shadow-xs"
                    : "bg-card text-muted-foreground border-border/80 hover:border-primary/40 hover:text-foreground",
                )}
              >
                {sub.name}
              </button>
            );
          })}
        </div>
        {drawerSubjectId !== chapter.subject_id && drawerSelectedSubject && (
          <div className="max-h-40 overflow-y-auto space-y-1 rounded-xl border border-border/70 bg-secondary/30 p-1.5">
            {(drawerSelectedSubject.chapters ?? []).map((sc: any, idx: number) => (
              <Link
                key={sc.id}
                to="/learn/$slug"
                params={{ slug: sc.slug }}
                onClick={() => setMobileDrawerOpen(false)}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-foreground hover:bg-card hover:text-primary transition-colors truncate"
              >
                <span className="text-[10px] font-bold text-muted-foreground shrink-0">
                  {idx + 1}.
                </span>
                <span className="truncate">{sc.title}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderChapterSwitcher = () => {
    if (!siblingChapters || siblingChapters.length <= 1) return null;
    return (
      <div className="relative w-full">
        <div className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-primary flex items-center">
          <Layers className="size-3.5" />
        </div>
        <select
          value={chapter.id}
          onChange={(e) => {
            const selected = siblingChapters.find((sc: any) => sc.id === e.target.value);
            if (selected && selected.id !== chapter.id) {
              setMobileDrawerOpen(false);
              void navigate({ to: "/learn/$slug", params: { slug: selected.slug } });
            }
          }}
          aria-label={`Switch Chapter in ${chapter.subjects?.name ?? "Subject"}`}
          className="w-full appearance-none rounded-xl border border-border/80 bg-card pl-8 pr-7 py-2 text-xs font-semibold text-foreground shadow-xs focus:outline-hidden focus:ring-2 focus:ring-primary/40 cursor-pointer truncate hover:border-primary/50 transition-colors"
        >
          {siblingChapters.map((sc: any, idx: number) => (
            <option key={sc.id} value={sc.id} className="bg-popover text-foreground py-1 font-medium">
              {idx + 1}. {sc.title}{sc.hasAudio ? " (Audio)" : ""}
            </option>
          ))}
        </select>
        <div className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground flex items-center">
          <ChevronDown className="size-3.5" />
        </div>
      </div>
    );
  };

  const renderLessonCard = (lesson: Lesson, index: number, onSelect?: () => void) => {
    const meta = KIND_META[lesson.kind] ?? KIND_META.summary;
    const isDone = done.has(lesson.id);
    const isActive = active?.id === lesson.id;
    const isLessonScheduled = !isStaff && Boolean(lesson.scheduled_at && isScheduleInFuture(lesson.scheduled_at));
    const isUnlocked = Boolean(isStaff || user) || (!isLessonScheduled && (lesson.isFree || index === 0 || unlockedLessonIds.has(lesson.id)));

    return (
      <button
        key={lesson.id}
        type="button"
        onClick={() => {
          handleSelectLesson(lesson.id);
          onSelect?.();
        }}
        className={cn(
          "flex items-center gap-2.5 sm:gap-3 rounded-2xl border border-border/70 bg-card p-2.5 sm:p-3 text-left transition-all hover:border-primary/50 w-full min-w-0 overflow-hidden text-card-foreground shadow-sm",
          isActive && "border-primary bg-primary/10 ring-2 ring-primary/40 shadow-md",
        )}
      >
        <span
          className={cn(
            "grid size-8 sm:size-9 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground transition-colors text-xs font-bold",
            isActive && "bg-primary text-primary-foreground font-bold",
            isLessonScheduled && "bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30",
            !isUnlocked && !isActive && !isLessonScheduled && "text-amber-500/80",
          )}
        >
          {isLessonScheduled ? (
            <Clock className="size-3.5 text-amber-600 dark:text-amber-400" />
          ) : isUnlocked ? (
            <meta.icon className="size-4" />
          ) : (
            <Lock className="size-3.5 text-amber-500" />
          )}
        </span>
        <span className="min-w-0 flex-1 overflow-hidden">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground truncate">
            Step {index + 1} · {meta.label}
          </span>
          <span className="block truncate text-xs sm:text-sm font-semibold text-foreground">
            {lesson.title}
          </span>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            {isLessonScheduled ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded-md border border-amber-500/20">
                <Clock className="size-2.5" /> Unlocks {formatScheduleDate(lesson.scheduled_at)}
              </span>
            ) : (lesson.isFree || index === 0) ? (
              <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                Free Preview
              </span>
            ) : isUnlocked ? (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                <Check className="size-2.5" /> Unlocked
              </span>
            ) : (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                Sign in free
              </span>
            )}
            {lesson.test && (
              <span className="inline-flex items-center gap-0.5 rounded-md bg-primary/15 px-1 py-0.2 text-[9px] font-bold text-primary">
                <Sparkles className="size-2" /> Quiz
              </span>
            )}
          </div>
        </span>
        {isDone ? (
          <CheckCircle2 className="size-4 sm:size-5 shrink-0 text-accent" />
        ) : (
          <Circle className="size-4 sm:size-5 shrink-0 text-muted-foreground/40" />
        )}
      </button>
    );
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 py-4 sm:py-6 min-w-0 pb-28 sm:pb-12 overflow-x-clip">
      {/* Staff Preview Mode Banner */}
      {isStaff && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-primary/40 bg-gradient-to-r from-primary/15 via-orange-500/10 to-amber-500/10 px-4 py-2.5 text-xs text-foreground shadow-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Badge className="bg-primary text-primary-foreground font-bold text-[10px] shrink-0">
              Staff / Teacher View
            </Badge>
            <span className="truncate text-xs font-semibold">
              All audio lectures, notes, and tests are 100% unlocked for your preview.
            </span>
          </div>
          <Button asChild size="sm" variant="outline" className="h-7 text-[11px] gap-1 bg-background hover:bg-accent/40 font-bold shrink-0">
            <Link to="/teach">
              <Edit3 className="size-3 text-primary" /> Teacher Studio
            </Link>
          </Button>
        </div>
      )}

      {/* Breadcrumb (Desktop & Mobile — P1-6) */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center justify-between gap-3 mb-3 flex-wrap"
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap text-xs sm:text-sm">
          {sidebarCollapsed && (
            <Button
              variant="outline"
              size="sm"
              onClick={toggleSidebar}
              className="hidden lg:inline-flex items-center gap-1.5 rounded-xl h-8 px-3 text-xs font-bold shadow-xs border-primary/30 text-primary hover:bg-primary/10 transition-all mr-1"
              title="Open Chapters & Lessons Sidebar"
            >
              <PanelLeftOpen className="size-4" />
              <span>Chapters ({lessons.length})</span>
            </Button>
          )}
          <Link
            to="/learn"
            search={{ class: classLevelForChapter } as any}
            className="font-semibold text-muted-foreground hover:text-primary transition-colors whitespace-nowrap"
          >
            Class {classLevelForChapter}
          </Link>
          {chapter.subjects?.name && (
            <>
              <ChevronRight className="size-3.5 text-muted-foreground/50 shrink-0" />
              <Link
                to="/learn"
                search={{ class: classLevelForChapter, subject: chapter.subjects?.slug ?? chapter.subject_id } as any}
                className="font-semibold text-muted-foreground hover:text-primary transition-colors whitespace-nowrap"
              >
                {chapter.subjects.name}
              </Link>
            </>
          )}
          <ChevronRight className="size-3.5 text-muted-foreground/50 shrink-0" />
          <span className="font-bold text-primary truncate max-w-[200px] sm:max-w-xs">
            {chapter.title}
          </span>
        </div>
      </nav>

      {/* Mobile Sticky Bar & Trigger (Visible only on < lg) */}
      <div className="lg:hidden sticky top-0 z-20 -mx-3 px-3 py-2 bg-background/95 backdrop-blur-md border-b border-border/70 flex items-center justify-between gap-2 shadow-xs mb-3">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-card border border-border/80 text-left min-w-0 flex-1 hover:border-primary/50 shadow-xs active:scale-[0.98] transition-all"
          title="Open Playlist & Chapters"
        >
          <div className="size-6 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Layers className="size-3.5" />
          </div>
          <div className="min-w-0 flex-1 truncate">
            <span className="text-[10px] font-bold text-primary block leading-none">
              Chapters &amp; Lectures ▾
            </span>
            <span className="text-xs font-semibold text-foreground truncate block mt-0.5">
              {active?.title ?? chapter.title}
            </span>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <Button
            size="icon"
            variant="outline"
            disabled={prevLesson === null}
            onClick={() => prevLesson && handleSelectLesson(prevLesson.id)}
            className="size-8 rounded-lg h-8 w-8"
            title="Previous lecture"
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="text-[11px] font-bold text-muted-foreground px-1">
            {activeIndex + 1}/{lessons.length}
          </span>
          <Button
            size="icon"
            variant="outline"
            disabled={nextLesson === null}
            onClick={() => nextLesson && handleSelectLesson(nextLesson.id)}
            className="size-8 rounded-lg h-8 w-8"
            title="Next lecture"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>

      {/* Mobile Sheet Drawer: Concise ~50% screen width so main screen stays visible */}
      <Sheet open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
        <SheetContent
          side="left"
          onCloseAutoFocus={(e) => e.preventDefault()}
          className="w-[58vw] sm:w-[50vw] max-w-[320px] min-w-[240px] p-3 sm:p-4 flex flex-col gap-3 overflow-y-auto"
        >
          <SheetHeader className="text-left pb-2 border-b border-border/60">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                Class {chapter.subjects?.class_level ?? DEFAULT_CLASS_LEVEL}
              </span>
              <span className="text-[11px] text-muted-foreground font-semibold truncate">
                {chapter.subjects?.name}
              </span>
            </div>
            <SheetTitle className="text-sm font-bold text-foreground mt-0.5 truncate" title={chapter.title}>
              {chapter.title}
            </SheetTitle>
          </SheetHeader>

          {renderDrawerSubjectTabs()}

          {siblingChapters && siblingChapters.length > 1 && (
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                Switch Chapter
              </span>
              {renderChapterSwitcher()}
            </div>
          )}

          {user && lessons.length > 0 && (
            <div className="rounded-xl bg-secondary/50 p-2">
              <div className="flex justify-between text-[11px] font-semibold">
                <span className="text-muted-foreground">Progress</span>
                <span className="text-primary font-bold">{percent}%</span>
              </div>
              <Progress value={percent} className="mt-1 h-1.5" />
            </div>
          )}

          {test && (
            <Button
              size="sm"
              className="w-full rounded-xl shadow-glow font-semibold text-xs h-8"
              onClick={() => {
                setMobileDrawerOpen(false);
                user
                  ? navigate({ to: "/test/$testId", params: { testId: test.id } })
                  : navigate({ to: "/auth" });
              }}
            >
              <Sparkles className="size-3.5 mr-1" /> Chapter Test
            </Button>
          )}

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5 min-h-0">
            <div className="flex items-center justify-between pb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                Lectures ({lessons.length})
              </span>
            </div>
            {lessons.map((lesson: Lesson, idx: number) => {
              const isDone = done.has(lesson.id);
              const isActive = active?.id === lesson.id;
              const isLessonScheduled = !isStaff && Boolean(lesson.scheduled_at && isScheduleInFuture(lesson.scheduled_at));
              const isUnlocked = Boolean(isStaff || user) || (!isLessonScheduled && (lesson.isFree || idx === 0 || unlockedLessonIds.has(lesson.id)));
              const meta = KIND_META[lesson.kind] ?? KIND_META.summary;

              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => {
                    handleSelectLesson(lesson.id);
                    setMobileDrawerOpen(false);
                  }}
                  className={cn(
                    "w-full text-left p-2 rounded-xl border transition-all flex items-center gap-2",
                    isActive
                      ? "bg-primary/15 border-primary text-foreground shadow-xs ring-1 ring-primary/40 font-bold"
                      : "bg-card/90 border-border/70 hover:border-primary/40 text-foreground"
                  )}
                >
                  <span
                    className={cn(
                      "size-6 rounded-lg flex items-center justify-center text-[10px] font-bold shrink-0",
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-secondary-foreground"
                    )}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-xs truncate leading-snug", isActive ? "font-bold text-primary" : "font-medium text-foreground")}>
                      {lesson.title}
                    </p>
                    <div className="flex items-center gap-1.5 mt-0.5 text-[9px] text-muted-foreground">
                      <span>{meta.label}</span>
                      {isLessonScheduled ? (
                        <span className="text-amber-600 font-semibold">· Scheduled</span>
                      ) : isUnlocked ? (
                        <span className="text-emerald-600 font-semibold">· Free</span>
                      ) : (
                        <span className="text-amber-600 font-semibold">· 10 cr</span>
                      )}
                    </div>
                  </div>
                  {isDone ? (
                    <CheckCircle2 className="size-3.5 text-accent shrink-0" />
                  ) : (
                    <Circle className="size-3 text-muted-foreground/30 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>

      {/* Main Workspace Layout */}
      <div className="flex gap-5 sm:gap-6 items-start min-w-0 w-full">
        {/* Desktop Sidebar / Mini-rail */}
        <aside className="hidden lg:flex flex-col shrink-0 sticky top-20">
          {sidebarCollapsed ? (
            /* Mini-Rail (Choti si patti) */
            <div className="w-[64px] rounded-2xl border border-border/70 bg-card p-2 flex flex-col items-center gap-2 shadow-sm">
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleSidebar}
                title="Expand playlist"
                className="size-10 rounded-xl hover:bg-primary/10 text-primary"
              >
                <PanelLeftOpen className="size-5" />
              </Button>
              <div className="w-8 h-px bg-border/80 my-0.5" />
              <div className="flex flex-col gap-2 overflow-y-auto max-h-[calc(100vh-14rem)] pr-0.5 py-1 scrollbar-none">
                {lessons.map((lesson: Lesson, index: number) => {
                  const meta = KIND_META[lesson.kind] ?? KIND_META.summary;
                  const isDone = done.has(lesson.id);
                  const isActive = active?.id === lesson.id;
                  const isLessonScheduled = Boolean(lesson.scheduled_at && isScheduleInFuture(lesson.scheduled_at));
                  const isUnlocked = Boolean(isStaff || user) || (!isLessonScheduled && (lesson.isFree || index === 0 || unlockedLessonIds.has(lesson.id)));

                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => handleSelectLesson(lesson.id)}
                      title={`Step ${index + 1}: ${lesson.title} (${isLessonScheduled ? "Scheduled" : isUnlocked ? "Available" : "Locked"})`}
                      className={cn(
                        "relative group flex size-10 items-center justify-center rounded-xl border border-transparent transition-all shrink-0",
                        isActive
                          ? "bg-primary text-primary-foreground font-bold shadow-md ring-2 ring-primary/40"
                          : "bg-secondary/60 text-secondary-foreground hover:bg-secondary hover:border-border",
                      )}
                    >
                      {isLessonScheduled ? (
                        <Clock className="size-3.5 text-amber-500" />
                      ) : isUnlocked ? (
                        <meta.icon className="size-4.5" />
                      ) : (
                        <Lock className="size-3.5 text-amber-500" />
                      )}
                      {isDone && (
                        <span className="absolute -top-1 -right-1 size-3 bg-emerald-500 rounded-full border-2 border-background flex items-center justify-center">
                          <Check className="size-2 text-white stroke-[3]" />
                        </span>
                      )}
                      <span
                        className={cn(
                          "absolute -bottom-1.5 left-1/2 -translate-x-1/2 text-[9px] px-1 font-bold rounded-full",
                          isActive ? "bg-background text-foreground shadow-xs" : "bg-muted text-muted-foreground",
                        )}
                      >
                        {index + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
              {test && (
                <>
                  <div className="w-8 h-px bg-border/80 my-0.5" />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() =>
                      user
                        ? navigate({ to: "/test/$testId", params: { testId: test.id } })
                        : navigate({ to: "/auth" })
                    }
                    title={`Take Chapter Test: ${test.title}`}
                    className="size-10 rounded-xl text-primary hover:bg-primary/10"
                  >
                    <Sparkles className="size-4" />
                  </Button>
                </>
              )}
            </div>
          ) : (
            /* Expanded Sidebar */
            <div className="w-[320px] xl:w-[350px] rounded-2xl border border-border/70 bg-card p-3.5 flex flex-col gap-3 shadow-sm max-h-[calc(100vh-6rem)] overflow-hidden">
              <div className="flex items-center justify-between gap-2 pb-1 border-b border-border/60">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                      Class {chapter.subjects?.class_level ?? DEFAULT_CLASS_LEVEL}
                    </span>
                    <span className="text-xs font-semibold text-muted-foreground truncate">
                      {chapter.subjects?.name}
                    </span>
                  </div>
                  <h2 className="text-sm font-bold text-foreground truncate mt-0.5">
                    {chapter.title}
                  </h2>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={toggleSidebar}
                  title="Collapse playlist into mini-rail"
                  className="size-8 rounded-xl text-muted-foreground hover:text-foreground shrink-0"
                >
                  <PanelLeftClose className="size-4" />
                </Button>
              </div>

              {renderDrawerSubjectTabs()}

              {renderChapterSwitcher()}

              {user && lessons.length > 0 && (
                <div className="rounded-xl bg-secondary/40 p-2.5">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-muted-foreground">Progress</span>
                    <span className="text-primary font-bold">{percent}%</span>
                  </div>
                  <Progress value={percent} className="mt-1.5 h-1.5" />
                </div>
              )}

              <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-0">
                <div className="flex items-center justify-between px-0.5 pb-0.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Lectures ({lessons.length})
                  </span>
                </div>
                {lessons.map((lesson: Lesson, index: number) => renderLessonCard(lesson, index))}
                {lessons.length === 0 && (
                  <div className="rounded-xl p-4 text-xs text-muted-foreground text-center">
                    No lessons published for this chapter yet.
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>

        {/* Main Learning Stage */}
        <main className="min-w-0 flex-1 flex flex-col gap-4 w-full">
          {active && (
            <Card id="lesson-player" className="shadow-card rounded-2xl sm:rounded-3xl border-border/70 p-4 sm:p-6 w-full min-w-0 overflow-hidden scroll-mt-16">
              <LessonPanel
                lesson={active}
                chapterTest={test}
                routeTab={routeSearch.tab}
                isAlreadyUnlocked={Boolean(isStaff) || unlockedLessonIds.has(active.id)}
                isFirstLesson={activeIndex === 0}
                isUnlocksLoading={chapterUnlocksQuery.isLoading}
                done={done.has(active.id)}
                pending={complete.isPending}
                signedIn={Boolean(user)}
                userId={user?.id ?? null}
                userCredits={profile?.credits ?? 0}
                unlocking={unlock.isPending}
                onUnlock={() => unlock.mutate(active.id)}
                onComplete={() => complete.mutate(active.id)}
                isStaff={Boolean(isStaff)}
                chapterId={chapter.id}
                chapterSlug={chapter.slug}
                chapterTitle={chapter.title}
                subjectId={chapter.subject_id}
                subjectName={chapter.subjects?.name}
                classLevel={classLevelForChapter}
                nextLessonTitle={nextLesson?.title || (targetNextChapter ? `Chapter: ${targetNextChapter.title}` : undefined)}
                onNextLesson={
                  nextLesson
                    ? () => handleSelectLesson(nextLesson.id, true)
                    : targetNextChapter
                    ? () => handleAdvanceToNextChapter(targetNextChapter)
                    : undefined
                }
                onPrevLesson={prevLesson ? () => handleSelectLesson(prevLesson.id, true) : undefined}
                hasNextLesson={Boolean(nextLesson || targetNextChapter)}
                hasPrevLesson={Boolean(prevLesson)}
                nextLessonId={nextLesson?.id}
                autoPlay={isAutoplay || playbackContinuation}
                isPodcastMode={isPodcastMode}
                onTogglePodcastMode={handleTogglePodcastMode}
                referralCode={profile?.referral_code}
              />
            </Card>
          )}

          {/* Sequential Navigation Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl border border-border/60 bg-card/60">
            <Button
              variant="outline"
              size="sm"
              disabled={prevLesson === null}
              onClick={() => prevLesson && handleSelectLesson(prevLesson.id)}
              className="rounded-full gap-1 text-xs"
            >
              <ChevronLeft className="size-3.5" /> Previous
            </Button>
            <span className="text-xs font-semibold text-muted-foreground truncate hidden xs:inline">
              Lecture {activeIndex + 1} of {lessons.length}
            </span>
            {nextLesson ? (
              <Button
                size="sm"
                onClick={() => handleSelectLesson(nextLesson.id)}
                className="rounded-full gap-1 text-xs font-semibold"
              >
                Next <ChevronRight className="size-3.5" />
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {test && (
                  <Button
                    size="sm"
                    onClick={() =>
                      user
                        ? navigate({ to: "/test/$testId", params: { testId: test.id } })
                        : navigate({ to: "/auth" })
                    }
                    className="rounded-full gap-1 text-xs font-semibold shadow-glow"
                  >
                    <Sparkles className="size-3 mr-1" /> Chapter Test
                  </Button>
                )}
                {targetNextChapter ? (
                  <Button
                    size="sm"
                    variant={test ? "outline" : "default"}
                    onClick={() => handleAdvanceToNextChapter(targetNextChapter)}
                    className="rounded-full gap-1 text-xs font-semibold"
                  >
                    <span className="truncate max-w-[130px] sm:max-w-[200px]">Next: {targetNextChapter.title}</span>
                    <ChevronRight className="size-3.5 shrink-0" />
                  </Button>
                ) : !test ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      navigate({
                        to: "/learn",
                        search: { subject: chapter.subject_id, chapter: chapter.id } as any,
                      })
                    }
                    className="rounded-full text-xs font-semibold"
                  >
                    All Chapters ➔
                  </Button>
                ) : null}
              </div>
            )}
          </div>

          {/* Class 11–12 Practice Portal CTA */}
          {(classLevelForChapter === 11 || classLevelForChapter === 12) && (
            <div className="rounded-2xl border border-primary/30 bg-primary/5 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs sm:text-sm font-bold text-foreground">
                  JEE Main / NEET Practice — Free
                </p>
                <p className="text-[11px] sm:text-xs text-muted-foreground">
                  Chapter practice aur past-year papers ke liye free practice portal kholo.
                </p>
              </div>
              <Button
                asChild
                size="sm"
                className="rounded-full font-bold text-xs gap-1.5 shrink-0 w-full sm:w-auto min-h-[40px]"
              >
                <a
                  href="https://practice.studytube.co.in"
                  target="_blank"
                  rel="noreferrer"
                  onClick={() =>
                    trackEvent("practice_portal_click", {
                      class_level: classLevelForChapter,
                      subject: chapter.subjects?.name ?? undefined,
                      chapter_slug: chapter.slug,
                      source: "chapter",
                    })
                  }
                >
                  <Sparkles className="size-3.5 shrink-0" />
                  <span>Is chapter ki JEE/NEET practice</span>
                </a>
              </Button>
            </div>
          )}

          {/* About this Chapter Section */}
          {chapter.description && (
            <div className="rounded-2xl border border-border/60 bg-card/40 p-4 text-xs sm:text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground text-xs uppercase tracking-wide">
                  About this Chapter
                </span>
                {chapter.description.length > 120 && (
                  <button
                    type="button"
                    onClick={() => setShowFullDesc((prev) => !prev)}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    {showFullDesc ? "Show less ▴" : "Show more ▾"}
                  </button>
                )}
              </div>
              <p className={cn("mt-1.5 text-muted-foreground break-words transition-all leading-relaxed", !showFullDesc && "line-clamp-2")}>
                {chapter.description}
              </p>
            </div>
          )}
        </main>
      </div>

      {/* P2-6: Floating mobile bottom Prev/Next pill removed so it never overlaps the mini-player or lesson content;
          Prev/Next remains cleanly accessible in both the top sticky bar and the in-card Sequential Navigation Bar. */}

      <VictoryModal
        open={victoryOpen}
        xpEarned={victoryXp}
        creditsEarned={victoryCredits}
        title={nextLesson ? "Lesson Completed" : "Chapter Finished"}
        message={
          nextLesson
            ? `Great job on completing "${active?.title ?? "this lesson"}". Keep up the momentum!`
            : `Phenomenal achievement! You completed all lectures in "${chapter.title}". Ready for the chapter quiz or next chapter?`
        }
        nextLabel={
          nextLesson
            ? `Next: ${nextLesson.title}`
            : test
            ? "Take Chapter Quiz"
            : nextChapter
            ? `Go to Next Chapter: ${nextChapter.title} ➔`
            : "Explore All Chapters"
        }
        onPlayNext={handlePlayNext}
        secondaryAction={
          !nextLesson && test && nextChapter
            ? {
                label: `Go to Next Chapter: ${nextChapter.title} ➔`,
                onClick: () => {
                  setVictoryOpen(false);
                  void navigate({ to: "/learn/$slug", params: { slug: nextChapter.slug } });
                },
              }
            : undefined
        }
        onDirectClose={() => setVictoryOpen(false)}
      />
    </div>
  );
}

type ResourceTab = {
  key: string;
  label: string;
  icon: typeof Headphones;
  hint: string;
  render: () => React.ReactNode;
};

function LessonPanel({
  lesson,
  chapterTest,
  routeTab,
  isAlreadyUnlocked,
  isFirstLesson,
  isUnlocksLoading,
  done,
  pending,
  signedIn,
  userId,
  userCredits,
  unlocking,
  onUnlock,
  onComplete,
  isStaff,
  chapterId,
  chapterSlug,
  chapterTitle,
  subjectId,
  subjectName,
  classLevel,
  onNextLesson,
  onPrevLesson,
  hasNextLesson,
  hasPrevLesson,
  nextLessonTitle,
  nextLessonId,
  autoPlay,
  isPodcastMode,
  onTogglePodcastMode,
  referralCode,
}: {
  lesson: Lesson;
  chapterTest?: { id: string; title: string; duration_minutes: number | null; questionCount?: number } | null;
  routeTab?: string;
  isAlreadyUnlocked: boolean;
  isFirstLesson: boolean;
  isUnlocksLoading: boolean;
  done: boolean;
  pending: boolean;
  signedIn: boolean;
  userId: string | null;
  userCredits: number;
  unlocking: boolean;
  onUnlock: () => void;
  onComplete: () => void;
  isStaff?: boolean;
  chapterId?: string;
  chapterSlug?: string;
  chapterTitle?: string;
  subjectId?: string;
  subjectName?: string;
  classLevel?: number;
  onNextLesson?: () => void;
  onPrevLesson?: () => void;
  hasNextLesson?: boolean;
  hasPrevLesson?: boolean;
  nextLessonTitle?: string;
  nextLessonId?: string;
  autoPlay?: boolean;
  isPodcastMode?: boolean;
  onTogglePodcastMode?: (enabled: boolean) => void;
  referralCode?: string | null;
}) {
  const queryClient = useQueryClient();
  const [watching, setWatching] = useState(false);
  const [isOfflineReady, setIsOfflineReady] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [offlinePromptOpen, setOfflinePromptOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const isSharedUrl =
    typeof window !== "undefined" &&
    (new URLSearchParams(window.location.search).get("shared") === "1" ||
      new URLSearchParams(window.location.search).get("shared") === "true");
  const isGuestEligible = !userId && isSharedUrl && canGuestPlaySharedLesson(lesson.id);
  const [guestQuota, setGuestQuota] = useState(() => getGuestSharedQuota());

  const onActiveChange = useCallback((value: boolean) => setWatching(value), []);

  useEffect(() => {
    let alive = true;
    isLessonOffline(lesson.id).then((ready) => {
      if (alive) setIsOfflineReady(ready);
    });
    return () => {
      alive = false;
    };
  }, [lesson.id]);

  const handlePreloadNext = useCallback(() => {
    if (!nextLessonId) return;
    void queryClient
      .fetchQuery({
        queryKey: ["lesson-access", nextLessonId, userId, false],
        queryFn: () =>
          userId
            ? getLessonAccess({ data: { lessonId: nextLessonId } })
            : getPublicLessonAccess({ data: { lessonId: nextLessonId, isShared: false } }),
        staleTime: 1000 * 60 * 60,
      })
      .then((res) => {
        const audioUrl = res?.media?.audio;
        if (audioUrl && !res?.locked) {
          warmNextLessonAudio(nextLessonId, audioUrl);
        }
      })
      .catch(() => {
        // Silent — next lecture falls back to normal load on switch
      });
  }, [nextLessonId, queryClient, userId]);

  const accessQuery = useQuery({
    queryKey: ["lesson-access", lesson.id, userId, isGuestEligible],
    queryFn: async () => {
      if (userId) {
        return getLessonAccess({ data: { lessonId: lesson.id } });
      }
      if (isGuestEligible) {
        recordGuestSharedLesson(lesson.id);
        setGuestQuota(getGuestSharedQuota());
        return getPublicLessonAccess({ data: { lessonId: lesson.id, isShared: true } });
      }
      return getPublicLessonAccess({ data: { lessonId: lesson.id, isShared: false } });
    },
    staleTime: 1000 * 60 * 60, // Keep access & media URL stable for 1 hour
    gcTime: 1000 * 60 * 60,
    retry: 2,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const [audioTimedOut, setAudioTimedOut] = useState(false);
  useEffect(() => {
    setAudioTimedOut(false);
    if (!accessQuery.isLoading) return;
    const timer = setTimeout(() => setAudioTimedOut(true), 12000);
    return () => clearTimeout(timer);
  }, [lesson.id, accessQuery.isLoading]);

  const access = accessQuery.data ?? null;
  const media = access?.media ?? null;
  const scheduledAt = lesson.scheduled_at || access?.scheduledAt;

  // Real-time schedule synchronization
  const [schedulePassed, setSchedulePassed] = useState(() => {
    if (!scheduledAt) return true;
    return !isScheduleInFuture(scheduledAt);
  });

  useEffect(() => {
    if (!scheduledAt) {
      setSchedulePassed(true);
      return;
    }
    const msUntil = new Date(scheduledAt).getTime() - Date.now();
    if (msUntil <= 0) {
      setSchedulePassed(true);
      return;
    }

    setSchedulePassed(false);

    // Auto-switch to live without page refresh when scheduled time hits
    const timer = setTimeout(() => {
      setSchedulePassed(true);
      void accessQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["chapter"] });
      soundFx.playSuccess();
      toast.success(`"${lesson.title}" is now LIVE.`);
    }, msUntil);

    return () => clearTimeout(timer);
  }, [scheduledAt, lesson.title, queryClient, accessQuery]);

  const isScheduled = !schedulePassed && Boolean(access?.isScheduled ?? (lesson.scheduled_at && isScheduleInFuture(lesson.scheduled_at)));
  const isStaffPreview = Boolean(access?.isStaffPreview || isStaff);

  // Unlocked & Locked evaluation:
  // If staff, signed in student, already known unlocked, lecture 1, or guest free shared lecture, locked is false from frame 1
  const isKnownUnlocked = Boolean(isStaff || signedIn) || (!isScheduled && (isFirstLesson || isAlreadyUnlocked || lesson.isFree || isGuestEligible));
  const locked = isStaff
    ? false
    : isScheduled && !isStaffPreview
      ? true
      : access
        ? access.locked
        : isKnownUnlocked
          ? false
          : isUnlocksLoading
            ? false
            : !isFirstLesson;
  const currentBalance = userCredits > 0 ? userCredits : (access?.balance ?? 0);

  // Auto-unlock in Podcast Mode for screen-free continuous listening:
  const isAutoUnlockingRef = useRef(false);

  useEffect(() => {
    isAutoUnlockingRef.current = false;
  }, [lesson.id]);

  useEffect(() => {
    if (!isPodcastMode || !locked || isUnlocksLoading || unlocking || isAutoUnlockingRef.current) {
      return;
    }

    if (!signedIn) {
      toast.info("Podcast Mode: Please sign in to continue to the next lecture.");
      return;
    }

    if (currentBalance >= 10) {
      isAutoUnlockingRef.current = true;
      onUnlock();
    } else {
      toast.error("⚠️ Low credits: Podcast Mode paused. Top up credits to continue.", {
        duration: 5000,
      });
    }
  }, [isPodcastMode, locked, isUnlocksLoading, unlocking, signedIn, currentBalance, onUnlock]);

  const [isBookmarked, setIsBookmarked] = useState(false);

  const bookmarkQuery = useQuery({
    queryKey: ["lesson-bookmarks", lesson.id, userId],
    queryFn: async () => {
      if (!userId) return false;
      const res = await listLessonBookmarks({ data: { lessonIds: [lesson.id] } });
      return res.some((b) => b.startsWith(`${lesson.id}:`));
    },
    enabled: Boolean(userId),
  });

  useEffect(() => {
    if (bookmarkQuery.data !== undefined) {
      setIsBookmarked(bookmarkQuery.data);
    }
  }, [bookmarkQuery.data]);

  const bookmarkMutation = useMutation({
    mutationFn: () => toggleLessonBookmark({ data: { lessonId: lesson.id, resource: "lesson" } }),
    onMutate: () => {
      setIsBookmarked((prev) => !prev);
    },
    onSuccess: (res) => {
      setIsBookmarked(res.bookmarked);
      void queryClient.invalidateQueries({ queryKey: ["revision"] });
      void queryClient.invalidateQueries({ queryKey: ["lesson-bookmarks"] });
      soundFx.playClick();
      if (res.bookmarked) {
        toast.success("Saved to your Revision list.");
      } else {
        toast.info("Removed from Revision list");
      }
    },
    onError: () => {
      setIsBookmarked((prev) => !prev);
      toast.error("Could not update revision list");
    },
  });

  const handleInitiateDownload = () => {
    soundFx.playClick();
    if (!userId) {
      toast.info("Sign in with Google to save lectures offline & earn Study Coins!");
      return;
    }
    setOfflinePromptOpen(true);
  };

  const handleConfirmDownload = async () => {
    setOfflinePromptOpen(false);
    setIsDownloading(true);
    setDownloadProgress(15);
    try {
      if (!isStaff) {
        await redeemCoinsForOffline({ data: { lessonId: lesson.id } });
        void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      }

      let audioToDownload = media?.audio ?? null;
      let pdfToDownload = media?.pdf ?? null;

      if (!audioToDownload && !pdfToDownload) {
        setDownloadProgress(25);
        const freshAccess = userId
          ? await getLessonAccess({ data: { lessonId: lesson.id } })
          : await getPublicLessonAccess({ data: { lessonId: lesson.id, isShared: isGuestEligible } });
        audioToDownload = freshAccess?.media?.audio ?? null;
        pdfToDownload = freshAccess?.media?.pdf ?? null;
      }

      if (!audioToDownload && !pdfToDownload) {
        throw new Error("No media file available to download for this lesson.");
      }

      await downloadLessonForOffline(
        lesson,
        audioToDownload,
        pdfToDownload,
        (pct) => setDownloadProgress(pct),
      );
      setIsOfflineReady(true);
      soundFx.playSuccess();
      toast.success("Saved offline (−10 Study Coins). Listen anytime without internet.");
    } catch (err: any) {
      toast.error(err?.message || "Could not download for offline.");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleRemoveOffline = async () => {
    soundFx.playClick();
    await removeOfflineLesson(lesson.id);
    setIsOfflineReady(false);
    toast.info("Offline copy removed.");
  };

  useEffect(() => {
    if (locked) setWatching(false);
  }, [locked]);

  // Reset watching state when lesson changes (since we no longer remount via key)
  useEffect(() => {
    setWatching(false);
    setIsOfflineReady(false);
    setIsDownloading(false);
    setDownloadProgress(0);
  }, [lesson.id]);

  // Proof of learning verification state (Audio listened, Video watched, Quiz passed, or active study)
  const [isVerified, setIsVerified] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem(`easypadhai_verified_${lesson.id}`) === "true";
      if (saved) setIsVerified(true);
    }
  }, [lesson.id]);

  useEffect(() => {
    if (access?.quizPassed) {
      setIsVerified(true);
      try {
        localStorage.setItem(`easypadhai_verified_${lesson.id}`, "true");
      } catch {}
    }
  }, [access?.quizPassed, lesson.id]);

  const handleVerified = useCallback((source?: string) => {
    setIsVerified((prev) => {
      if (!prev) {
        soundFx.playSuccess();
        toast.success("Learning verified! You can now mark this lecture complete ✓");
      }
      return true;
    });
    try {
      localStorage.setItem(`easypadhai_verified_${lesson.id}`, "true");
    } catch {}
  }, [lesson.id]);

  const tabs: ResourceTab[] = [];

  const navigate = useNavigate();

  const hasAudioOption = lesson.hasAudio || Boolean(media?.audio) || isOfflineReady;
  const hasVideoOption = lesson.hasVideo || Boolean(media?.video);
  const hasSummaryOption = Boolean(lesson.summary);
  const hasPdfOption = lesson.hasPdf || Boolean(media?.pdf);
  const hasQuizOption = Boolean(lesson.test);

  if (hasAudioOption) {
    tabs.push({
      key: "audio",
      label: "Audio",
      icon: Headphones,
      hint: "Listen to the lecture",
      render: () => {
        if (!media?.audio && !isOfflineReady && (accessQuery.isError || audioTimedOut)) {
          return (
            <div className="flex flex-col items-center justify-center p-6 sm:p-8 rounded-2xl border border-destructive/30 bg-destructive/5 text-center space-y-3">
              <Headphones className="size-8 text-destructive" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-foreground">Could not load this audio lecture</p>
                <p className="text-xs text-muted-foreground max-w-sm">
                  The connection took too long or failed. Please check your network and try again.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setAudioTimedOut(false);
                  void accessQuery.refetch();
                }}
                className="rounded-full font-bold px-5"
              >
                Retry audio
              </Button>
            </div>
          );
        }
        if (!media?.audio && !isOfflineReady && accessQuery.isLoading) {
          return (
            <div className="flex flex-col items-center justify-center p-8 rounded-2xl bg-secondary/30 text-muted-foreground space-y-2">
              <Loader2 className="size-7 text-primary animate-spin" />
              <span className="text-sm font-semibold">Loading audio lecture…</span>
              <span className="text-xs text-muted-foreground">Fetching stream link from server</span>
            </div>
          );
        }
        if (!media?.audio && !isOfflineReady && !locked) {
          return (
            <div className="flex flex-col items-center justify-center p-6 sm:p-8 rounded-2xl border border-border/70 bg-secondary/30 text-center space-y-3">
              <Headphones className="size-8 text-muted-foreground" />
              <p className="text-sm font-semibold text-foreground">Audio stream unavailable right now</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void accessQuery.refetch()}
                className="rounded-full font-bold px-5"
              >
                Retry audio
              </Button>
            </div>
          );
        }
        if (locked && !media?.audio && !isOfflineReady) {
          if (isPodcastMode && (unlocking || isAutoUnlockingRef.current)) {
            return (
              <div className="rounded-2xl border border-primary/30 bg-primary/5 p-8 text-center space-y-3">
                <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary animate-pulse">
                  <Headphones className="size-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-base font-bold text-foreground">Podcast Mode: Auto-Unlocking Lecture...</p>
                  <p className="text-xs sm:text-sm text-muted-foreground max-w-sm mx-auto">
                    Using 10 credits to seamlessly continue your listening session.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 text-xs font-semibold text-primary">
                  <Loader2 className="size-4 animate-spin" /> Loading audio stream...
                </div>
              </div>
            );
          }

          return (
            <div className="rounded-2xl border border-dashed border-primary/30 bg-primary/5 p-6 sm:p-8 text-center space-y-3">
              <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <Headphones className="size-6" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-bold text-foreground">100% Free for Easy Padhai Students</p>
                <p className="text-xs sm:text-sm text-muted-foreground max-w-sm mx-auto">
                  Sign in or create your free account in 5 seconds to access all audio lectures, notes, tests and streak rewards.
                </p>
              </div>
              {signedIn ? (
                <Button
                  size="sm"
                  className="rounded-full shadow-glow font-bold gap-1.5"
                  onClick={onUnlock}
                  disabled={unlocking || accessQuery.isLoading}
                >
                  {unlocking ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" /> Loading Lecture...
                    </>
                  ) : (
                    <>
                      <Unlock className="size-3.5" /> Start Learning Now
                    </>
                  )}
                </Button>
              ) : (
                <Button asChild size="sm" className="rounded-full font-bold shadow-glow px-6 h-9">
                  <Link to="/auth">Sign in Free to Continue →</Link>
                </Button>
              )}
            </div>
          );
        }
        return (
          <MediaPlayer
            value={media?.audio || ""}
            title={lesson.title}
            kind="audio"
            lessonId={lesson.id}
            onActiveChange={onActiveChange}
            onVerified={() => handleVerified("audio")}
            chapterId={chapterId}
            chapterSlug={chapterSlug}
            chapterTitle={chapterTitle}
            subjectId={subjectId}
            subjectName={subjectName}
            classLevel={classLevel}
            onNextTrack={onNextLesson}
            onPrevTrack={onPrevLesson}
            hasNextTrack={hasNextLesson}
            hasPrevTrack={hasPrevLesson}
            nextTrackTitle={nextLessonTitle}
            autoPlay={autoPlay}
            onPreloadNext={nextLessonId ? handlePreloadNext : undefined}
            isPodcastMode={isPodcastMode}
            onTogglePodcastMode={onTogglePodcastMode}
            userCredits={currentBalance}
            signedIn={signedIn}
            durationMinutes={lesson.duration_minutes}
            durationSeconds={lesson.duration_seconds ?? null}
            onShare={() => setShareOpen(true)}
          />
        );
      },
    });
  }

  if (hasVideoOption) {
    tabs.push({
      key: "video",
      label: "Video",
      icon: PlayCircle,
      hint: "Watch the explanation",
      render: () => {
        if (!media?.video && accessQuery.isLoading) {
          return (
            <div className="flex flex-col items-center justify-center p-8 rounded-2xl bg-secondary/30 text-muted-foreground animate-pulse space-y-2">
              <PlayCircle className="size-8 text-primary animate-pulse" />
              <span className="text-sm font-semibold">Loading video…</span>
            </div>
          );
        }
        if (locked && !media?.video) {
          return (
            <div className="rounded-2xl border border-dashed border-primary/30 bg-primary/5 p-6 sm:p-8 text-center space-y-3">
              <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <PlayCircle className="size-6" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-bold text-foreground">100% Free for Easy Padhai Students</p>
                <p className="text-xs sm:text-sm text-muted-foreground max-w-sm mx-auto">
                  Sign in or create your free account in 5 seconds to watch video lectures, notes, tests and streak rewards.
                </p>
              </div>
              {signedIn ? (
                <Button
                  size="sm"
                  className="rounded-full shadow-glow font-bold gap-1.5"
                  onClick={onUnlock}
                  disabled={unlocking || accessQuery.isLoading}
                >
                  {unlocking ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" /> Loading Lecture...
                    </>
                  ) : (
                    <>
                      <Unlock className="size-3.5" /> Start Learning Now
                    </>
                  )}
                </Button>
              ) : (
                <Button asChild size="sm" className="rounded-full font-bold shadow-glow px-6 h-9">
                  <Link to="/auth">Sign in Free to Watch →</Link>
                </Button>
              )}
            </div>
          );
        }
        return (
          <MediaPlayer
            value={media?.video || ""}
            videos={media?.videos}
            title={lesson.title}
            kind="video"
            lessonId={lesson.id}
            onActiveChange={onActiveChange}
            onVerified={() => handleVerified("video")}
            onShare={() => setShareOpen(true)}
          />
        );
      },
    });
  }

  if (hasSummaryOption) {
    tabs.push({
      key: "summary",
      label: "Summary",
      icon: BookOpen,
      hint: locked ? "Quick overview & key concept preview" : "Revise the key points",
      render: () => {
        if (!locked) {
          return (
            <div className="rounded-2xl bg-card border border-border/70 p-5 sm:p-7 text-[15px] leading-relaxed text-foreground/90 shadow-2xs space-y-5">
              <MarkdownRenderer content={lesson.summary || ""} />

              {/* Manual Confirmation Button for Summary Reading */}
              {!done && (
                <div className="pt-3 border-t border-border/60 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <BookOpen className="size-3.5 text-primary" />
                    <span>Finished reading the key points?</span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant={isVerified ? "secondary" : "outline"}
                    onClick={() => handleVerified("summary")}
                    className={cn(
                      "rounded-full text-xs font-bold gap-1.5 transition-all shadow-xs",
                      isVerified
                        ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/30"
                        : "border-primary/50 text-primary hover:bg-primary/10"
                    )}
                  >
                    <Check className="size-3.5" />
                    <span>{isVerified ? "Summary Read Verified ✓" : "I've read this summary ✓"}</span>
                  </Button>
                </div>
              )}
            </div>
          );
        }

        // Option 2: Smart Teaser (Guaranteed visible core concept preview + separate unlock card)
        const rawLines = (lesson.summary || "").split("\n").map((l) => l.trim()).filter(Boolean);
        const bodyLines: string[] = [];
        let headingText = "";
        for (const line of rawLines) {
          if (line.startsWith("#")) {
            if (!headingText) {
              headingText = line.replace(/^#+\s*/, "");
            }
          } else {
            bodyLines.push(line);
            if (bodyLines.length >= 3) break;
          }
        }

        const previewTitle = headingText || lesson.title;
        const previewContent =
          bodyLines.length > 0
            ? bodyLines.join("\n\n")
            : (lesson.summary?.slice(0, 250) || "In this lecture, fundamental concepts, key definitions, practical examples, and core formulas are systematically covered.");

        const blurredSnippet =
          "• Step-by-step problem derivations and solved board exam questions.\n• Key takeaways, memory tricks, and high-scoring formula summary.\n• Comprehensive conceptual points for rapid revision.";

        return (
          <div className="rounded-2xl bg-card border border-border/70 p-4 sm:p-7 text-[15px] leading-relaxed text-foreground/90 shadow-2xs space-y-4">
            {/* 1. Guaranteed Visible Concept Preview (2-3 lines) */}
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 sm:p-5 space-y-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary/15 text-primary">
                  <BookOpen className="size-3" /> Core Concept Preview
                </span>
                <span className="text-xs font-semibold text-muted-foreground truncate">
                  {previewTitle}
                </span>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed pt-1">
                <MarkdownRenderer content={previewContent} />
              </div>
            </div>

            {/* 2. Blurred Notes Teaser + Unlock Card (Completely separate block, cannot overlap preview) */}
            <div className="relative rounded-2xl border border-border/60 bg-secondary/20 p-5 sm:p-6 overflow-hidden flex flex-col items-center justify-center text-center min-h-[190px]">
              {/* Blurred background notes text */}
              <div className="absolute inset-0 p-5 select-none blur-[6px] opacity-35 pointer-events-none text-xs sm:text-sm leading-relaxed text-foreground">
                <p>{blurredSnippet}</p>
                <p className="mt-2">{blurredSnippet}</p>
              </div>

              {/* Gradient overlay to ensure text contrast */}
              <div className="absolute inset-0 bg-gradient-to-t from-background/90 via-background/70 to-background/50" />

              {/* Centered Unlock Card */}
              <div className="relative z-10 flex flex-col items-center gap-2.5 max-w-sm w-full py-1">
                <div className="size-9 sm:size-10 rounded-full bg-primary/15 text-primary flex items-center justify-center shadow-xs">
                  <Lock className="size-4 sm:size-5 text-amber-500" />
                </div>
                <div>
                  <h4 className="font-bold text-sm sm:text-base text-foreground">
                    Unlock Full Summary & Notes
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Audio, Video, Notes & Quiz all unlock together
                  </p>
                </div>
                {signedIn ? (
                  <div className="flex flex-col items-center gap-1.5 mt-1 w-full">
                    <Button
                      size="sm"
                      className="rounded-full shadow-glow font-bold gap-1.5 px-6"
                      onClick={onUnlock}
                      disabled={unlocking || accessQuery.isLoading}
                    >
                      {unlocking ? (
                        <>
                          <Loader2 className="size-3.5 animate-spin" /> Unlocking Lecture...
                        </>
                      ) : (
                        <>
                          <Unlock className="size-3.5" /> Unlock Lecture · {access?.cost ?? 10} Credits
                        </>
                      )}
                    </Button>
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      Balance: {currentBalance} credits
                    </span>
                  </div>
                ) : (
                  <Button asChild size="sm" className="rounded-full font-bold px-6 mt-1">
                    <Link to="/auth">Sign in to Unlock</Link>
                  </Button>
                )}
              </div>
            </div>
          </div>
        );
      },
    });
  }

  if (hasPdfOption) {
    tabs.push({
      key: "pdf",
      label: "Notes",
      icon: FileText,
      hint: "Open the PDF notes",
      render: () => {
        if (!media?.pdf && !isOfflineReady && accessQuery.isLoading) {
          return (
            <div className="flex flex-col items-center justify-center p-8 rounded-2xl bg-secondary/30 text-muted-foreground animate-pulse space-y-2">
              <FileText className="size-8 text-primary animate-pulse" />
              <span className="text-sm font-semibold">Loading PDF notes…</span>
            </div>
          );
        }
        if (locked && !media?.pdf && !isOfflineReady) {
          return (
            <div className="rounded-2xl border border-dashed border-primary/30 bg-primary/5 p-6 sm:p-8 text-center space-y-3">
              <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <FileText className="size-6" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-bold text-foreground">PDF Notes Locked</p>
                <p className="text-xs sm:text-sm text-muted-foreground max-w-sm mx-auto">
                  Unlock this lecture for 10 credits to view and read downloadable PDF study notes.
                </p>
              </div>
              {signedIn ? (
                <Button
                  size="sm"
                  className="rounded-full shadow-glow font-bold gap-1.5"
                  onClick={onUnlock}
                  disabled={unlocking || accessQuery.isLoading}
                >
                  {unlocking ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" /> Unlocking Lecture...
                    </>
                  ) : (
                    <>
                      <Unlock className="size-3.5" /> Unlock Lecture · {access?.cost ?? 10} Credits
                    </>
                  )}
                </Button>
              ) : (
                <Button asChild size="sm" className="rounded-full font-bold">
                  <Link to="/auth">Sign in to Unlock</Link>
                </Button>
              )}
            </div>
          );
        }
        return (
          <MediaPlayer
            value={media?.pdf || ""}
            title={lesson.title}
            kind="pdf"
            lessonId={lesson.id}
            onVerified={() => handleVerified("pdf")}
          />
        );
      },
    });
  }

  if (hasQuizOption) {
    tabs.push({
      key: "quiz",
      label: "Quick Quiz",
      icon: Sparkles,
      hint: locked
        ? "Unlock this lecture to take the quiz"
        : lesson.test?.questionCount
        ? `Test this lecture's concepts with ${lesson.test.questionCount} ${lesson.test.questionCount === 1 ? "question" : "questions"}`
        : "Test this lecture's concepts with interactive MCQs",
      render: () => {
        if (locked) {
          return (
            <div className="rounded-2xl border border-dashed border-primary/30 bg-primary/5 p-6 sm:p-8 text-center space-y-4 shadow-sm">
              <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <Lock className="size-6 text-amber-500" />
              </div>
              <div className="space-y-1">
                <h4 className="font-display text-lg sm:text-xl font-bold text-foreground">
                  Quiz Locked
                </h4>
                <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
                  Unlock this lecture for 10 credits to test your understanding with interactive MCQs and earn XP!
                </p>
              </div>
              {signedIn ? (
                <Button
                  size="lg"
                  className="rounded-full shadow-glow font-bold gap-2 px-8"
                  onClick={onUnlock}
                  disabled={unlocking || accessQuery.isLoading}
                >
                  {unlocking ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> Unlocking Lecture...
                    </>
                  ) : (
                    <>
                      <Unlock className="size-4" /> Unlock Lecture · {access?.cost ?? 10} Credits
                    </>
                  )}
                </Button>
              ) : (
                <Button asChild size="lg" className="rounded-full font-bold gap-2 px-8">
                  <Link to="/auth">Sign in to Unlock</Link>
                </Button>
              )}
            </div>
          );
        }

        return (
          <div className="rounded-2xl border border-primary/30 bg-primary/5 p-6 sm:p-8 text-center space-y-4 shadow-sm">
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-md">
              <Sparkles className="size-6" />
            </div>
            <div className="space-y-1">
              <h4 className="font-display text-lg sm:text-xl font-bold text-foreground">
                {lesson.test?.title || "Lesson Quick Quiz"}
              </h4>
              <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
                {lesson.test?.questionCount
                  ? `${lesson.test.questionCount} interactive ${lesson.test.questionCount === 1 ? "question" : "questions"} with instant explanations.`
                  : "Test your understanding of this lecture immediately with interactive MCQs."}
              </p>
            </div>
            <Button
              size="lg"
              className="rounded-full shadow-glow font-bold gap-2 px-8"
              onClick={() =>
                userId
                  ? navigate({ to: "/test/$testId", params: { testId: lesson.test!.id } })
                  : navigate({ to: "/auth" })
              }
            >
              <Sparkles className="size-4" />{" "}
              {userId ? "Start Lesson Quiz" : "Sign in free to start quiz"}
            </Button>
          </div>
        );
      },
    });
  }

  const defaultTabKey = hasAudioOption
    ? "audio"
    : hasVideoOption
      ? "video"
      : hasSummaryOption
        ? "summary"
        : hasPdfOption
          ? "pdf"
          : hasQuizOption
            ? "quiz"
            : "";

  const hasAnyPracticeTest = Boolean(lesson.test || chapterTest);
  const normalizeTabParam = (raw?: string | null): string | null => {
    if (!raw) return null;
    const t = raw.trim().toLowerCase();
    if (t === "quiz" || t === "practice") return hasAnyPracticeTest ? "quiz" : null;
    if (t === "listen" || t === "audio") return tabs.some((x) => x.key === "audio") ? "audio" : null;
    if (t === "watch" || t === "video") return tabs.some((x) => x.key === "video") ? "video" : null;
    if (t === "revise" || t === "summary" || t === "notes" || t === "pdf") {
      if (tabs.some((x) => x.key === "summary")) return "summary";
      if (tabs.some((x) => x.key === "pdf")) return "pdf";
    }
    return tabs.some((x) => x.key === t) ? t : null;
  };
  const resolvedRouteTab =
    normalizeTabParam(routeTab) ??
    (typeof window !== "undefined"
      ? normalizeTabParam(new URLSearchParams(window.location.search).get("tab"))
      : null);
  const [tabKey, setTabKey] = useState(resolvedRouteTab ?? defaultTabKey);
  useEffect(() => {
    if (resolvedRouteTab) {
      setTabKey(resolvedRouteTab);
    } else {
      setTabKey(defaultTabKey);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.id, defaultTabKey, routeTab]);
  const activeTab = tabs.find((t) => t.key === (tabKey || defaultTabKey)) ?? tabs[0] ?? null;

  const currentTabKey = activeTab?.key ?? defaultTabKey;
  const isReadingNotes = (currentTabKey === "summary" || currentTabKey === "pdf") && (typeof document === "undefined" || document.visibilityState === "visible");
  const isStudying = watching || isReadingNotes;

  // Active reading timer for Summary (25s of visible reading verifies learning)
  useEffect(() => {
    if (locked || isVerified || currentTabKey !== "summary") return;
    let readingSeconds = 0;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        readingSeconds += 1;
        if (readingSeconds >= 25) {
          handleVerified("summary");
          clearInterval(interval);
        }
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [locked, isVerified, currentTabKey, handleVerified]);

  const hasAV = hasAudioOption || hasVideoOption;
  const unverifiedTitle = !hasAV
    ? hasSummaryOption && hasPdfOption
      ? "Read Summary or Notes to Complete"
      : hasSummaryOption
      ? "Read Summary to Complete"
      : "Read PDF Notes to Complete"
    : "Study to Complete (Audio, Video, or Notes)";

  const unverifiedHint = !hasAV
    ? hasSummaryOption && hasPdfOption
      ? "Read summary for 25s (or mark read), view notes, or pass quiz"
      : hasSummaryOption
      ? "Read summary for 25s (or mark read), or pass quiz"
      : "Open fullscreen reader, download notes, or view for 25s"
    : "Listen audio, watch video, read notes/summary, or pass quiz";

  const unverifiedToast = !hasAV
    ? hasSummaryOption && hasPdfOption
      ? "To complete this lecture, please read the summary (25s or click 'I\\'ve read'), view/download the PDF notes, or pass the quiz!"
      : hasSummaryOption
      ? "To complete this lecture, please read the summary (25s or click 'I\\'ve read this summary'), or pass the quiz!"
      : "To complete this lecture, please open fullscreen reader, save/download notes, or view for 25s!"
    : "To complete this lecture, please listen to the audio (70%+), watch video, read notes/summary, or pass the quiz!";

  const { celebration, closeCelebration } = useStudyHeartbeat(lesson.id, isStudying, Boolean(userId) && !locked);

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0 w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 min-w-0">
        <div className="min-w-0 flex-1">
          <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-primary">
            {(KIND_META[lesson.kind] ?? KIND_META.summary).label}
          </span>
          <h2 className="font-display text-xl sm:text-2xl font-bold break-words leading-tight mt-0.5">
            {lesson.title}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isOfflineReady ? (
            <div className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 text-emerald-600 text-xs font-bold">
              <Check className="size-3.5" />
              <span>Offline Ready</span>
              <button
                type="button"
                onClick={handleRemoveOffline}
                className="ml-1 text-muted-foreground hover:text-destructive"
                title="Remove offline copy"
              >
                <Trash2 className="size-3" />
              </button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={handleInitiateDownload}
              disabled={isDownloading}
              className="rounded-full text-xs font-semibold h-8 gap-1.5 border-primary/40 hover:bg-primary/10"
            >
              {isDownloading ? (
                <span>Downloading {downloadProgress}%</span>
              ) : (
                <>
                  <Download className="size-3.5 text-primary" />
                  <span>Download Offline</span>
                </>
              )}
            </Button>
          )}

          {/* Save for Revision / Bookmark Button */}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (!userId) {
                navigate({ to: "/auth" });
                return;
              }
              bookmarkMutation.mutate();
            }}
            disabled={bookmarkMutation.isPending}
            className={cn(
              "rounded-full text-xs font-semibold h-8 gap-1.5 transition-all",
              isBookmarked
                ? "border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold"
                : "border-border/70 hover:border-amber-500/40 text-muted-foreground hover:text-foreground"
            )}
            title={isBookmarked ? "Saved in Revision" : "Save for Revision"}
          >
            <Bookmark className={cn("size-3.5", isBookmarked && "fill-amber-500 text-amber-500")} />
            <span>{isBookmarked ? "Saved" : "Save for Revision"}</span>
          </Button>

          {/* Share Audio Lecture Button */}
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShareOpen(true)}
            className="rounded-full text-xs font-bold h-8 gap-1.5 border-primary/50 text-primary hover:bg-primary/10 transition-all active:scale-95 shadow-2xs"
            title="Share this lecture / दोस्तों के साथ शेयर करें"
          >
            <Share2 className="size-3.5" />
            <span>Share</span>
          </Button>

          <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-secondary-foreground">
            ~{lesson.duration_minutes ?? 10} min
          </span>
        </div>
      </div>


      {isScheduled && !isStaffPreview ? (
        <div className="rounded-3xl border border-amber-500/30 bg-gradient-to-b from-amber-500/15 via-amber-500/5 to-transparent p-6 sm:p-10 text-center space-y-4 shadow-sm">
          <div className="mx-auto grid size-16 place-items-center rounded-3xl bg-amber-500/15 text-amber-600 dark:text-amber-400 shadow-inner">
            <Clock className="size-8 animate-pulse" />
          </div>
          <div className="space-y-2 max-w-md mx-auto">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 px-3 py-1 text-xs font-bold uppercase tracking-wider border border-amber-500/30">
              <Calendar className="size-3" /> Scheduled Release
            </span>
            <h3 className="font-display text-xl sm:text-2xl font-bold text-foreground">
              Premieres on {formatScheduleDate(scheduledAt)}
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              This lecture has been scheduled by your teacher. All resources (Audio, Video, Notes, and Quiz) will automatically unlock at the scheduled time!
            </p>
          </div>
          <div className="pt-2 flex justify-center">
            <div className="rounded-2xl border border-border/80 bg-background/80 px-4 py-2 text-xs font-medium text-muted-foreground flex items-center gap-2 shadow-xs">
              <span className="size-2 rounded-full bg-amber-500 animate-ping" />
              Stay tuned · Check back on {formatScheduleDate(scheduledAt)}
            </div>
          </div>
        </div>
      ) : (
        <>
          {isStaffPreview && scheduledAt && formatScheduleDate(scheduledAt) && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-300 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-amber-500 animate-ping shrink-0" />
                <span>
                  <strong>Teacher Early Access Preview:</strong> This lecture is scheduled for students on{" "}
                  <strong>{formatScheduleDate(scheduledAt)}</strong>. You can test and verify media below.
                </span>
              </div>
              <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-300 shrink-0 font-bold">
                Staff Preview
              </Badge>
            </div>
          )}

          {/* Guest Shared Welcome Banner (Free Lecture 1 or 2) */}
          {!userId && isGuestEligible && (
            <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-r from-emerald-500/15 via-emerald-500/10 to-transparent p-3.5 sm:p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-center gap-3 min-w-0">
                <div className="grid size-10 place-items-center rounded-2xl bg-emerald-500 text-white shrink-0 shadow-xs">
                  <Gift className="size-5" />
                </div>
                <div className="min-w-0 text-center sm:text-left">
                  <p className="text-xs sm:text-sm font-bold text-foreground flex items-center justify-center sm:justify-start gap-1.5 flex-wrap">
                    <span>Welcome to Easy Padhai</span>
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                      Free Shared Lecture {Math.min(2, guestQuota.used || 1)} of 2
                    </span>
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                    पूरा ऑडियो लेक्चर बिना किसी साइन-अप के सुनें। Class 9–12 के सभी लाइव लेक्चर्स और नोट्स ऑनलाइन फ्री हैं।
                  </p>
                </div>
              </div>
              <Button asChild size="sm" className="rounded-full font-bold text-xs shrink-0 shadow-xs px-4 h-8 bg-emerald-600 hover:bg-emerald-700 text-white">
                <Link to="/auth">Sign In Free →</Link>
              </Button>
            </div>
          )}

          {/* 4-Step Learning Journey Stepper: Listen -> Watch -> Revise -> Practice */}
          {(() => {
            const practiceTest = lesson.test || chapterTest || null;
            const audioTab = tabs.find((t) => t.key === "audio") ?? null;
            const videoTab = tabs.find((t) => t.key === "video") ?? null;
            const summaryTab = tabs.find((t) => t.key === "summary") ?? null;
            const pdfTab = tabs.find((t) => t.key === "pdf") ?? null;
            const quizTab = tabs.find((t) => t.key === "quiz") ?? null;

            const fourSteps = [
              {
                key: "listen",
                step: 1,
                label: "Listen",
                icon: Headphones,
                available: Boolean(audioTab),
                hint: audioTab ? "Listen to the audio lecture" : "Audio for this lesson is coming soon.",
                render: () =>
                  audioTab ? (
                    audioTab.render()
                  ) : (
                    <div className="rounded-2xl border border-dashed border-border/80 bg-secondary/25 p-6 text-center space-y-1.5">
                      <Headphones className="size-7 text-muted-foreground mx-auto" />
                      <p className="text-sm font-bold text-foreground">Listen — Coming soon</p>
                      <p className="text-xs text-muted-foreground">Audio narration for this lesson has not been uploaded yet.</p>
                    </div>
                  ),
              },
              {
                key: "watch",
                step: 2,
                label: "Watch",
                icon: PlayCircle,
                available: Boolean(videoTab),
                hint: videoTab ? "Watch the visual explanation" : "Video for this lesson is coming soon.",
                render: () =>
                  videoTab ? (
                    videoTab.render()
                  ) : (
                    <div className="rounded-2xl border border-dashed border-border/80 bg-secondary/25 p-6 text-center space-y-1.5">
                      <PlayCircle className="size-7 text-muted-foreground mx-auto" />
                      <p className="text-sm font-bold text-foreground">Watch — Coming soon</p>
                      <p className="text-xs text-muted-foreground">No video has been added for this lesson yet.</p>
                    </div>
                  ),
              },
              {
                key: "revise",
                step: 3,
                label: "Revise",
                icon: BookOpen,
                available: Boolean(summaryTab || pdfTab),
                hint:
                  summaryTab || pdfTab
                    ? "Short summary and notes for quick revision"
                    : "Revision notes for this lesson are coming soon.",
                render: () => {
                  if (!summaryTab && !pdfTab) {
                    return (
                      <div className="rounded-2xl border border-dashed border-border/80 bg-secondary/25 p-6 text-center space-y-1.5">
                        <BookOpen className="size-7 text-muted-foreground mx-auto" />
                        <p className="text-sm font-bold text-foreground">Revise — Coming soon</p>
                        <p className="text-xs text-muted-foreground">Summary notes for this lesson have not been added yet.</p>
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-4">
                      {summaryTab && summaryTab.render()}
                      {pdfTab && pdfTab.render()}
                    </div>
                  );
                },
              },
              {
                key: "practice",
                step: 4,
                label: "Practice",
                icon: Sparkles,
                available: Boolean(practiceTest),
                hint: practiceTest
                  ? "Free · unlimited practice with instant explanations"
                  : "Practice test for this lesson is coming soon.",
                render: () => {
                  if (!practiceTest) {
                    return (
                      <div className="rounded-2xl border border-dashed border-border/80 bg-secondary/25 p-6 text-center space-y-1.5">
                        <Sparkles className="size-7 text-muted-foreground mx-auto" />
                        <p className="text-sm font-bold text-foreground">Practice — Coming soon</p>
                        <p className="text-xs text-muted-foreground">No practice test is live for this lesson or chapter yet.</p>
                      </div>
                    );
                  }
                  if (quizTab && lesson.test) {
                    return quizTab.render();
                  }
                  return (
                    <div className="rounded-2xl border border-primary/30 bg-primary/5 p-6 sm:p-8 text-center space-y-4 shadow-sm">
                      <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-md">
                        <Sparkles className="size-6" />
                      </div>
                      <div className="space-y-1">
                        <h4 className="font-display text-lg sm:text-xl font-bold text-foreground">
                          {practiceTest.title}
                        </h4>
                        <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
                          {practiceTest.questionCount && practiceTest.questionCount > 0
                            ? `${practiceTest.questionCount} ${practiceTest.questionCount === 1 ? "question" : "questions"} · `
                            : ""}
                          Free · unlimited practice{userId ? "" : " with a free account"}. Instant scoring and step-by-step explanations after submission.
                        </p>
                      </div>
                      <Button
                        size="lg"
                        className="rounded-full shadow-glow font-bold gap-2 px-8"
                        onClick={() =>
                          userId
                            ? navigate({ to: "/test/$testId", params: { testId: practiceTest.id } })
                            : navigate({ to: "/auth" })
                        }
                      >
                        <Sparkles className="size-4" />{" "}
                        {userId ? "Start Practice Test" : "Sign in free to start quiz"}
                      </Button>
                    </div>
                  );
                },
              },
            ];

            const activeStepKey =
              tabKey === "audio"
                ? "listen"
                : tabKey === "video"
                ? "watch"
                : tabKey === "summary" || tabKey === "pdf"
                ? "revise"
                : tabKey === "quiz"
                ? "practice"
                : fourSteps.find((s) => s.available)?.key || "listen";

            const activeStepObj = fourSteps.find((s) => s.key === activeStepKey) ?? fourSteps[0];
            const readyCount = fourSteps.filter((s) => s.available).length;

            const selectStep = (key: string) => {
              if (key === "listen") setTabKey("audio");
              else if (key === "watch") setTabKey("video");
              else if (key === "revise") setTabKey(summaryTab ? "summary" : "pdf");
              else setTabKey("quiz");
            };

            return (
              <div className="space-y-4 min-w-0 w-full">
                {/* Stepper Header & Progress */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-muted-foreground px-0.5">
                    <span className="uppercase tracking-wider">4-Step Lesson Journey</span>
                    <span>
                      {`${readyCount} of 4 steps live`}{done ? " · Lesson Completed" : ""}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 rounded-2xl bg-secondary/60 p-1.5 w-full min-w-0">
                    {fourSteps.map((s) => {
                      const isActive = activeStepObj.key === s.key;
                      return (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() => selectStep(s.key)}
                          className={cn(
                            "flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 rounded-xl px-2.5 py-2 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                            isActive
                              ? "bg-card text-foreground shadow-card ring-1 ring-primary/30"
                              : s.available
                              ? "text-muted-foreground hover:text-foreground hover:bg-card/50"
                              : "text-muted-foreground/60 hover:text-muted-foreground",
                          )}
                        >
                          <s.icon className={cn("size-3.5 shrink-0", isActive && "text-primary")} />
                          <span>
                            {s.step}. {s.label}
                          </span>
                          {!s.available && (
                            <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded-full bg-secondary text-muted-foreground">
                              Soon
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Guest Preview Notice (no fake balance!) */}
                {!userId && !locked && (
                  <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <span className="text-foreground font-medium">
                      You&apos;re listening to a free preview — sign in free to unlock all lectures and track progress.
                    </span>
                    <Button asChild size="sm" className="rounded-full font-bold text-xs h-7 px-3.5 shrink-0">
                      <Link to="/auth">Sign in free</Link>
                    </Button>
                  </div>
                )}

                {locked && !isKnownUnlocked && !accessQuery.isLoading && (
                  <div className="rounded-2xl sm:rounded-3xl border border-dashed border-primary/40 bg-primary/5 p-4 sm:p-6 text-center min-w-0">
                    <span className="mx-auto grid size-10 sm:size-12 place-items-center rounded-2xl bg-primary/15 text-amber-500">
                      <Lock className="size-5 sm:size-6" />
                    </span>
                    <h3 className="mt-3 font-display text-base sm:text-lg font-bold">
                      {isSharedUrl && !isGuestEligible
                        ? "Free preview limit reached"
                        : "Sign in free to continue this chapter"}
                    </h3>
                    <p className="mx-auto mt-1 max-w-md text-xs sm:text-sm text-muted-foreground">
                      {isSharedUrl && !isGuestEligible
                        ? "You've listened to 2 free shared previews. Sign in free to access all live chapters, notes, and unlimited practice tests."
                        : "All live chapters, audio lectures, summaries, and practice tests are free online when you sign in."}
                    </p>
                    {signedIn ? (
                      <Button className="mt-4 w-full sm:w-auto rounded-full font-bold shadow-glow gap-2" disabled={unlocking || accessQuery.isLoading} onClick={onUnlock}>
                        {unlocking ? (
                          <>
                            <Loader2 className="size-4 animate-spin" /> Loading Lecture...
                          </>
                        ) : (
                          <>
                            <Unlock className="size-4" /> Continue Learning Free
                          </>
                        )}
                      </Button>
                    ) : (
                      <Button asChild className="mt-4 w-full sm:w-auto rounded-full font-bold">
                        <Link to="/auth">Sign in free to unlock all lectures</Link>
                      </Button>
                    )}
                  </div>
                )}

                {/* Active Step Content */}
                <div className="space-y-2.5 min-w-0 w-full">
                  <p className="text-xs sm:text-sm text-muted-foreground">{activeStepObj.hint}</p>
                  {activeStepObj.render()}
                </div>
              </div>
            );
          })()}
        </>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-border/70 pt-4 w-full">
        <div className="flex flex-wrap items-center gap-2">
          {!signedIn ? (
            <Button asChild className="w-full sm:w-auto rounded-full font-semibold">
              <Link to="/auth">Sign in to track progress</Link>
            </Button>
          ) : isScheduled && !isStaffPreview ? (
            <Button
              disabled
              variant="outline"
              className="w-full sm:w-auto rounded-full text-xs font-semibold gap-1.5 opacity-85 border-amber-500/40 text-amber-700 dark:text-amber-400 bg-amber-500/10"
            >
              <Clock className="size-3.5" /> Scheduled for {formatScheduleDate(scheduledAt)}
            </Button>
          ) : locked && !isKnownUnlocked ? (
            <Button
              className="w-full sm:w-auto rounded-full font-bold shadow-glow gap-1.5"
              disabled={unlocking || accessQuery.isLoading}
              onClick={onUnlock}
            >
              {unlocking ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Unlocking Lecture...</span>
                </>
              ) : accessQuery.isLoading ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Checking access...</span>
                </>
              ) : (
                <>
                  <Unlock className="size-4 text-amber-300" />
                  <span>Unlock Lecture to Learn (+10 XP · +10 Credits)</span>
                </>
              )}
            </Button>
          ) : done ? (
            <Button
              variant="secondary"
              className="w-full sm:w-auto rounded-full gap-1.5 font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 cursor-default"
              disabled
            >
              <Check className="size-4 stroke-[3]" />
              <span>Completed ✓</span>
            </Button>
          ) : isVerified ? (
            <Button
              className={cn(
                "w-full sm:w-auto rounded-full font-bold shadow-glow bg-emerald-600 hover:bg-emerald-700 text-white gap-2 px-6",
                pending ? "opacity-90" : "animate-pulse"
              )}
              disabled={pending}
              onClick={onComplete}
            >
              {pending ? (
                <>
                  <Loader2 className="size-4 animate-spin text-white" />
                  <span>Claiming XP & Credits... ✨</span>
                </>
              ) : (
                <>
                  <Check className="size-4 stroke-[3]" />
                  <span>Mark Complete · +10 XP · +{CREDIT_REWARDS.lessonComplete} Credits</span>
                </>
              )}
            </Button>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <Button
                variant="outline"
                className="w-full sm:w-auto rounded-full text-xs sm:text-sm font-semibold border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/5 hover:bg-amber-500/10 gap-1.5"
                onClick={() => toast.info(unverifiedToast)}
              >
                <Lock className="size-3.5 text-amber-500" />
                <span>{unverifiedTitle}</span>
              </Button>
              <span className="text-[11px] text-muted-foreground">
                {unverifiedHint}
              </span>
            </div>
          )}

          {signedIn && !locked && (
            <VisitAgainButton lessonId={lesson.id} resource={(activeTab?.key ?? "lesson") as string} />
          )}
        </div>

        {isStudying && !locked && (
          <span className="text-xs font-semibold text-accent text-center sm:text-right">
            Counting study time · +{CREDIT_REWARDS.studyBlock} credits every 10 min
          </span>
        )}
      </div>

      <StudyCelebrationModal
        open={Boolean(celebration?.open)}
        onClose={closeCelebration}
        awardedCredits={celebration?.awarded ?? 5}
        totalMinutesToday={celebration?.totalMinutes ?? 10}
      />

      <Dialog open={offlinePromptOpen} onOpenChange={setOfflinePromptOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6 sm:p-7">
          <DialogHeader className="space-y-2 text-center sm:text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
              <Download className="size-6" />
            </div>
            <DialogTitle className="font-display text-xl font-bold">
              Save for Offline Study 📥
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
              Study anywhere on the go without active internet or data consumption.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="rounded-2xl border border-border/80 bg-secondary/30 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="text-muted-foreground">Online Learning:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full text-xs">
                  Free Online
                </span>
              </div>
              <div className="flex items-center justify-between text-xs sm:text-sm pt-1 border-t border-border/50">
                <span className="text-muted-foreground">Offline Download Reward:</span>
                <span className="font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                  <Coins className="size-3.5" /> 10 Study Coins
                </span>
              </div>
              <div className="flex items-center justify-between text-xs sm:text-sm pt-1 border-t border-border/50">
                <span className="text-muted-foreground">Your Balance:</span>
                <span className="font-bold text-foreground flex items-center gap-1">
                  <Coins className="size-3.5 text-amber-500" /> {currentBalance} Coins
                </span>
              </div>
            </div>

            {currentBalance >= 10 ? (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground text-center">
                  You have enough coins earned from your learning progress! Redeem 10 coins to save this lecture offline.
                </p>
                <Button
                  className="w-full rounded-full font-bold gap-2 py-5 text-sm shadow-glow"
                  onClick={handleConfirmDownload}
                  disabled={isDownloading}
                >
                  <Download className="size-4" /> Redeem 10 Coins & Download Offline
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-center text-xs text-amber-800 dark:text-amber-200">
                  You need 10 Study Coins for offline saving (Current: {currentBalance} Coins). Online streaming is completely FREE!
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Button
                    variant="outline"
                    className="rounded-full text-xs font-bold py-4"
                    onClick={() => {
                      setOfflinePromptOpen(false);
                      setTabKey("audio");
                    }}
                  >
                    Listen Online (Free)
                  </Button>
                  <Button
                    className="rounded-full text-xs font-bold gap-1.5 py-4"
                    onClick={() => {
                      setOfflinePromptOpen(false);
                      navigate({ to: "/wallet" });
                    }}
                  >
                    <Gift className="size-3.5" /> Earn Coins
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Share Lecture Modal */}
      <ShareLectureDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        lessonTitle={lesson.title}
        chapterTitle={chapterTitle || ""}
        subjectName={subjectName}
        durationMinutes={
          lesson.duration_minutes ??
          (lesson.duration_seconds ? lesson.duration_seconds / 60 : null)
        }
        shareUrl={typeof window !== "undefined" ? window.location.href : ""}
        referralCode={referralCode}
      />
    </div>
  );
}

function VisitAgainButton({ lessonId, resource }: { lessonId: string; resource: string }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);

  const bookmarks = useQuery({
    queryKey: ["lesson-bookmarks", lessonId],
    queryFn: () => listLessonBookmarks({ data: { lessonIds: [lessonId] } }),
  });

  const marked = (bookmarks.data ?? []).includes(`${lessonId}:${resource}`);

  const toggle = useMutation({
    mutationFn: () => toggleLessonBookmark({ data: { lessonId, resource: resource as never, note } }),
    onSuccess: (res) => {
      setOpen(false);
      setNote("");
      void bookmarks.refetch();
      void queryClient.invalidateQueries({ queryKey: ["revision"] });
      toast.success(res.bookmarked ? "Added to Visit again" : "Removed from Visit again");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (marked) {
    return (
      <Button
        variant="secondary"
        className="rounded-full"
        disabled={toggle.isPending}
        onClick={() => toggle.mutate()}
      >
        <BookmarkCheck className="size-4" /> Saved to Visit again
      </Button>
    );
  }

  if (!open) {
    return (
      <Button variant="outline" className="rounded-full" onClick={() => setOpen(true)}>
        <Bookmark className="size-4" /> Visit again
      </Button>
    );
  }

  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="What felt confusing? (optional)"
        className="min-w-[200px] flex-1 rounded-full border border-border bg-background px-4 py-2 text-sm outline-none focus:border-primary"
      />
      <Button className="rounded-full" disabled={toggle.isPending} onClick={() => toggle.mutate()}>
        Save
      </Button>
      <Button variant="ghost" className="rounded-full" onClick={() => setOpen(false)}>
        Cancel
      </Button>
    </div>
  );
}

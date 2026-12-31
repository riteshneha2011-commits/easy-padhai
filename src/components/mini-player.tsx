import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Headphones, Loader2, Pause, Play, RotateCcw, RotateCw, X } from "lucide-react";
import { useAudioPlayer, formatAudioTime } from "@/hooks/use-audio-player";
import { cn } from "@/lib/utils";

export function MiniPlayer() {
  const {
    track,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    togglePlay,
    skip,
    close,
  } = useAudioPlayer();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });

  if (!track) return null;

  // Never show inside private family route
  if (pathname === "/family" || pathname.startsWith("/family/")) return null;

  // Hide when the student is actively looking at this exact lesson page
  const isOnSameChapter =
    track.chapterSlug && pathname === `/learn/${track.chapterSlug}`;
  let currentLessonParam: string | null = null;
  try {
    if (searchStr) {
      currentLessonParam = new URLSearchParams(searchStr).get("lesson");
    }
  } catch {}
  const isViewingActiveTrack =
    isOnSameChapter && (!currentLessonParam || currentLessonParam === track.lessonId);

  if (isViewingActiveTrack) return null;

  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleOpenLesson = () => {
    if (!track.chapterSlug) return;
    void navigate({
      to: "/learn/$slug",
      params: { slug: track.chapterSlug },
      search: { lesson: track.lessonId } as any,
    });
  };

  return (
    <div
      role="region"
      aria-label="Audio Mini Player"
      className={cn(
        "fixed left-0 right-0 z-30 border-t border-border/80 bg-card/98 backdrop-blur-xl shadow-2xl",
        // Sit right above mobile bottom nav (h-16 = 64px) on mobile, flush at bottom on desktop
        "bottom-16 md:bottom-0",
      )}
    >
      {/* Thin Progress Bar */}
      <div className="h-1 w-full bg-secondary overflow-hidden">
        <div
          className="h-full bg-primary transition-[width] duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-2.5 sm:px-6">
        {/* Tap title to jump back to lesson */}
        <button
          type="button"
          onClick={handleOpenLesson}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left rounded-xl py-1.5 pr-2 hover:bg-secondary/60 transition-colors min-h-[44px]"
          title="Return to lesson"
        >
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Headphones className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs sm:text-sm font-bold text-foreground leading-tight">
              {track.title}
            </p>
            <p className="truncate text-[10px] sm:text-xs text-muted-foreground leading-tight mt-0.5">
              {track.chapterTitle ? `${track.chapterTitle} · ` : ""}
              <span className="font-mono">
                {formatAudioTime(currentTime)}
                {duration > 0 ? ` / ${formatAudioTime(duration)}` : ""}
              </span>
            </p>
          </div>
        </button>

        {/* Playback Controls (tap targets >= 44px on mobile) */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => skip(-15)}
            aria-label="Rewind 15 seconds"
            title="Rewind 15s"
            className="hidden xs:flex size-10 sm:size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors relative"
          >
            <RotateCcw className="size-4" />
            <span className="sr-only">-15s</span>
          </button>

          <button
            type="button"
            onClick={() => void togglePlay()}
            aria-label={isPlaying ? "Pause audio" : "Play audio"}
            title={isPlaying ? "Pause" : "Play"}
            className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 active:scale-95 transition-all"
          >
            {isBuffering ? (
              <Loader2 className="size-5 animate-spin" />
            ) : isPlaying ? (
              <Pause className="size-5 fill-current" />
            ) : (
              <Play className="size-5 ml-0.5 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={() => skip(15)}
            aria-label="Forward 15 seconds"
            title="Forward 15s"
            className="hidden xs:flex size-10 sm:size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
          >
            <RotateCw className="size-4" />
            <span className="sr-only">+15s</span>
          </button>

          <button
            type="button"
            onClick={close}
            aria-label="Close mini player and stop audio"
            title="Stop & close"
            className="flex size-11 sm:size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/15 hover:text-destructive transition-colors ml-0.5"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

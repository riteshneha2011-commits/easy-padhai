import { useEffect, useState } from "react";
import {
  Gauge,
  Headphones,
  Info,
  Loader2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SkipBack,
  SkipForward,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SITE_CONTACT } from "@/components/site-footer";
import { PLAYBACK_RATES } from "@/lib/media";
import { haptics } from "@/lib/haptics";
import { soundFx } from "@/lib/sound-effects";
import {
  APP_BUILD_ID,
  isPodcastDebugEnabled,
  subscribePodcastDebug,
  clearPodcastDebugEvents,
  type PodcastDebugEvent,
} from "@/lib/podcast-preload";
import { useAudioPlayer, formatAudioTime } from "@/hooks/use-audio-player";
import { cn } from "@/lib/utils";

type GlobalAudioPlayerUIProps = {
  src: string;
  title: string;
  lessonId?: string;
  chapterId?: string;
  chapterSlug?: string;
  chapterTitle?: string;
  subjectId?: string;
  subjectName?: string;
  classLevel?: number;
  durationMinutes?: number | null;
  durationSeconds?: number | null;
  isLoadingUrl?: boolean;
  autoPlay?: boolean;
  hasNextTrack?: boolean;
  hasPrevTrack?: boolean;
  nextTrackTitle?: string;
  onNextTrack?: () => void;
  onPrevTrack?: () => void;
  onVerified?: () => void;
  onActiveChange?: (active: boolean) => void;
  onPreloadNext?: () => void;
  onTogglePodcastMode?: (enabled: boolean) => void;
  onShare?: () => void;
};

export function GlobalAudioPlayerUI({
  src,
  title,
  lessonId,
  chapterId,
  chapterSlug,
  chapterTitle,
  subjectId,
  subjectName,
  classLevel,
  durationMinutes = null,
  durationSeconds = null,
  isLoadingUrl = false,
  autoPlay = false,
  hasNextTrack,
  hasPrevTrack,
  nextTrackTitle,
  onNextTrack,
  onPrevTrack,
  onVerified,
  onActiveChange,
  onPreloadNext,
  onTogglePodcastMode,
  onShare,
}: GlobalAudioPlayerUIProps) {
  const player = useAudioPlayer();
  const [hasLoadedSrc, setHasLoadedSrc] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugEvents, setDebugEvents] = useState<PodcastDebugEvent[]>([]);

  useEffect(() => {
    if (!isPodcastDebugEnabled()) return;
    setDebugOpen(true);
    return subscribePodcastDebug(setDebugEvents);
  }, []);

  const effectiveId = lessonId || src.split("?")[0];
  const cleanSrc = src.split("?")[0];
  const isCurrentTrack = player.track?.lessonId === effectiveId;

  // Register live lesson callbacks so Next/Prev/Verified/Active work even after navigation
  useEffect(() => {
    if (!effectiveId) return;
    return player.registerCallbacks(effectiveId, {
      onNextTrack,
      onPrevTrack,
      onVerified,
      onActiveChange,
      onPreloadNext,
    });
  }, [effectiveId, onNextTrack, onPrevTrack, onVerified, onActiveChange, onPreloadNext, player.registerCallbacks]);

  // Load this lesson into the single global audio element when URL is ready
  useEffect(() => {
    if (!src || !effectiveId) return;
    // Do NOT interrupt a currently playing different lesson when the student only *browses* another page
    // unless autoPlay (Next/Prev/Podcast continuation) was explicitly requested!
    if (player.track && player.track.lessonId !== effectiveId && player.isPlaying && !autoPlay) {
      setHasLoadedSrc(false);
      return;
    }
    setHasLoadedSrc(true);
    player.loadTrack(
      {
        lessonId: effectiveId,
        src,
        cleanSrc,
        title,
        chapterId,
        chapterSlug,
        chapterTitle,
        subjectId,
        subjectName,
        classLevel,
        durationMinutes,
        durationSeconds,
        hasNextTrack,
        hasPrevTrack,
        nextTrackTitle,
      },
      { autoPlay, continuation: autoPlay },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveId, cleanSrc, autoPlay]);

  const handleTogglePlay = async () => {
    if (!isCurrentTrack && src) {
      setHasLoadedSrc(true);
      player.loadTrack(
        {
          lessonId: effectiveId,
          src,
          cleanSrc,
          title,
          chapterId,
          chapterSlug,
          chapterTitle,
          subjectId,
          subjectName,
          classLevel,
          durationMinutes,
          durationSeconds,
          hasNextTrack,
          hasPrevTrack,
          nextTrackTitle,
        },
        { autoPlay: true },
      );
      return;
    }
    await player.togglePlay();
  };

  const isPlaying = isCurrentTrack && player.isPlaying;
  const isBuffering = isCurrentTrack && player.isBuffering;
  const currentTime = isCurrentTrack ? player.currentTime : 0;
  const duration = isCurrentTrack ? player.duration : 0;
  const errorMsg = isCurrentTrack ? player.errorMsg : null;
  const resumeOffer =
    isCurrentTrack && player.resumeOffer?.lessonId === effectiveId ? player.resumeOffer : null;

  const togglePodcast = () => {
    haptics.light();
    const next = !player.isPodcastMode;
    player.setPodcastMode(next);
    onTogglePodcastMode?.(next);
    if (next && player.announceNext) {
      soundFx.primeSpeech();
    }
    toast[next ? "success" : "info"](
      next
        ? "Podcast Mode ON: Continuous playback enabled."
        : "Podcast Mode OFF: Standard playback mode active.",
    );
  };

  return (
    <div className="rounded-2xl sm:rounded-3xl border border-border/80 bg-linear-to-b from-card to-secondary/30 p-4 sm:p-6 shadow-sm space-y-4 min-w-0 w-full overflow-hidden">
      {/* Resume from saved position affordance */}
      {resumeOffer && !isPlaying && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/35 bg-primary/10 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <RotateCcw className="size-3.5 text-primary shrink-0" />
            <span>Saved position at {formatAudioTime(resumeOffer.position)}</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="h-8 rounded-full px-3 text-xs font-bold shadow-xs"
              onClick={() => void player.acceptResume()}
            >
              Resume from {formatAudioTime(resumeOffer.position)}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 rounded-full px-3 text-xs font-semibold"
              onClick={() => player.dismissResume()}
            >
              Start over
            </Button>
          </div>
        </div>
      )}

      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="flex size-10 sm:size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Headphones className="size-5 sm:size-6" />
          </div>
          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="flex items-center gap-2">
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-primary truncate">
                Audio Lecture · CDN Edge Stream
              </p>
              {(isBuffering || isLoadingUrl) && (
                <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground animate-pulse">
                  <Loader2 className="size-2.5 animate-spin" />
                  {isLoadingUrl ? "Loading lecture…" : "Buffering"}
                </span>
              )}
            </div>
            <h4 className="truncate text-sm sm:text-base font-bold text-foreground">
              {title || "Audio Lesson"}
            </h4>
          </div>
        </div>

        {/* Share / Podcast / Announce Controls */}
        <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-auto flex-wrap">
          {onShare && (
            <button
              type="button"
              onClick={onShare}
              title="Share this audio lecture"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-2xs select-none active:scale-95 border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 min-h-[36px]"
            >
              <Share2 className="size-3.5" />
              <span>Share</span>
            </button>
          )}
          <button
            type="button"
            onClick={togglePodcast}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-2xs select-none active:scale-95 border min-h-[36px]",
              player.isPodcastMode
                ? "bg-primary text-primary-foreground border-primary shadow-xs ring-2 ring-primary/20"
                : "bg-secondary text-muted-foreground border-border hover:border-primary/40 hover:text-foreground",
            )}
          >
            <Sparkles className="size-3.5" />
            <span>Podcast: {player.isPodcastMode ? "ON" : "OFF"}</span>
          </button>
          {player.isPodcastMode && (
            <button
              type="button"
              onClick={() => {
                haptics.light();
                const next = !player.announceNext;
                player.setAnnounceNext(next);
                if (next) soundFx.primeSpeech();
                toast.info(next ? "Announce next lecture: ON" : "Announce next lecture: OFF");
              }}
              className={cn(
                "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold transition-all shadow-2xs select-none active:scale-95 border min-h-[36px]",
                player.announceNext
                  ? "bg-primary/10 text-primary border-primary/40"
                  : "bg-secondary text-muted-foreground border-border hover:text-foreground",
              )}
            >
              <span>Announce: {player.announceNext ? "ON" : "OFF"}</span>
            </button>
          )}
          <span
            title="Audio keeps playing in the mini-player as you browse"
            className="hidden sm:inline-flex size-7 items-center justify-center rounded-full bg-secondary/80 border border-border text-muted-foreground"
          >
            <Info className="size-3.5" />
          </span>
        </div>
      </div>

      {/* Currently playing a different lesson hint */}
      {!hasLoadedSrc && !isCurrentTrack && player.track && player.isPlaying && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-muted-foreground flex flex-wrap items-center justify-between gap-2">
          <span>
            Currently playing <strong className="text-foreground">{player.track.title}</strong> in mini-player.
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 rounded-full text-[11px] font-bold"
            onClick={() => void handleTogglePlay()}
          >
            Switch to this lecture
          </Button>
        </div>
      )}

      {errorMsg && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <span className="font-medium">{errorMsg}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => player.recoverStream()}
            className="h-7 rounded-full border-destructive/40 px-3 text-[11px] font-bold text-destructive hover:bg-destructive/15"
          >
            Retry audio
          </Button>
        </div>
      )}

      {/* Scrubber */}
      <div className="space-y-1.5 w-full">
        <input
          type="range"
          min={0}
          max={duration || 100}
          step={0.1}
          value={currentTime}
          onChange={(e) => {
            if (isCurrentTrack) {
              player.seek(parseFloat(e.target.value));
            }
          }}
          aria-label="Audio playback position"
          className="h-2 w-full cursor-pointer appearance-none rounded-full bg-secondary accent-primary"
        />
        <div className="flex justify-between text-xs font-medium text-muted-foreground">
          <span>{formatAudioTime(currentTime)}</span>
          <span>
            {duration > 0
              ? formatAudioTime(duration)
              : durationSeconds && durationSeconds > 0
              ? formatAudioTime(durationSeconds)
              : durationMinutes && durationMinutes > 0
              ? `~${durationMinutes} min`
              : "00:00"}
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pt-1 w-full">
        <div className="flex items-center justify-center sm:justify-start gap-2 sm:gap-3">
          {hasPrevTrack && onPrevTrack && (
            <button
              type="button"
              onClick={() => (isCurrentTrack ? player.triggerPrev() : onPrevTrack())}
              title="Previous lecture"
              aria-label="Previous lecture"
              className="flex size-10 sm:size-9 items-center justify-center rounded-full bg-secondary text-muted-foreground transition-all hover:bg-primary/20 hover:text-primary active:scale-95 shrink-0"
            >
              <SkipBack className="size-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => isCurrentTrack && player.skip(-15)}
            title="Rewind 15 seconds"
            aria-label="Rewind 15 seconds"
            className="flex size-10 sm:size-9 items-center justify-center rounded-full bg-secondary text-muted-foreground transition-all hover:bg-primary/20 hover:text-primary active:scale-95 text-xs font-bold shrink-0"
          >
            -15s
          </button>

          <button
            type="button"
            onClick={() => void handleTogglePlay()}
            title={isPlaying ? "Pause" : "Play"}
            aria-label={isPlaying ? "Pause" : "Play"}
            disabled={isLoadingUrl}
            className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md transition-all hover:scale-105 active:scale-95 shrink-0 disabled:opacity-70"
          >
            {isBuffering || isLoadingUrl ? (
              <Loader2 className="size-6 animate-spin" />
            ) : isPlaying ? (
              <Pause className="size-6 fill-current" />
            ) : (
              <Play className="size-6 ml-0.5 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={() => isCurrentTrack && player.skip(15)}
            title="Forward 15 seconds"
            aria-label="Forward 15 seconds"
            className="flex size-10 sm:size-9 items-center justify-center rounded-full bg-secondary text-muted-foreground transition-all hover:bg-primary/20 hover:text-primary active:scale-95 text-xs font-bold shrink-0"
          >
            +15s
          </button>

          {hasNextTrack && onNextTrack && (
            <button
              type="button"
              onClick={() => (isCurrentTrack ? player.triggerNext() : onNextTrack())}
              title="Next lecture"
              aria-label="Next lecture"
              className="flex size-10 sm:size-9 items-center justify-center rounded-full bg-secondary text-muted-foreground transition-all hover:bg-primary/20 hover:text-primary active:scale-95 shrink-0"
            >
              <SkipForward className="size-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2">
          <button
            type="button"
            onClick={() => player.cycleSleepTimer()}
            title="Bedtime Sleep Timer"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold transition-all shadow-2xs select-none active:scale-95 min-h-[34px]",
              player.sleepTimer !== "off"
                ? "border-indigo-500/60 bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 ring-2 ring-indigo-500/30"
                : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground",
            )}
          >
            <Moon className={cn("size-3.5", player.sleepTimer !== "off" && "text-indigo-500 fill-indigo-500/30")} />
            <span>
              {player.sleepTimer === "off"
                ? "Sleep Timer"
                : player.sleepTimer === "end"
                ? "End"
                : player.sleepSecondsLeft !== null
                ? `${Math.floor(player.sleepSecondsLeft / 60)}:${(player.sleepSecondsLeft % 60).toString().padStart(2, "0")}`
                : `${player.sleepTimer}m`}
            </span>
          </button>

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1 sm:gap-1.5 min-w-0">
            <span className="mr-0.5 inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-muted-foreground">
              <Gauge className="size-3 sm:size-3.5" /> Speed
            </span>
            {PLAYBACK_RATES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => player.setRate(r)}
                className={cn(
                  "rounded-full border border-border px-2 py-0.5 sm:px-2.5 sm:py-1 text-[11px] sm:text-xs font-bold transition-colors",
                  player.rate === r
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground",
                )}
              >
                {r}×
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* AI Voice Disclosure */}
      <p className="border-t border-border/50 pt-3 text-[11px] leading-relaxed text-muted-foreground flex flex-wrap items-center justify-between gap-2">
        <span>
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
        </span>
        <span className="text-[10px] font-mono text-muted-foreground/70">
          Build {APP_BUILD_ID}
        </span>
      </p>

      {/* Live On-Screen Podcast Debug Panel (?podcast_debug=1 or localStorage ep_podcast_debug=1) */}
      {debugOpen && (
        <div className="rounded-xl border border-amber-500/40 bg-zinc-950 text-zinc-100 p-3 text-[10px] font-mono space-y-1.5">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-1">
            <span className="font-bold text-amber-300">
              Podcast Debug · {APP_BUILD_ID} · P:{player.isPodcastMode ? "ON" : "OFF"} · A:{player.announceNext ? "ON" : "OFF"}
            </span>
            <button
              type="button"
              onClick={() => clearPodcastDebugEvents()}
              className="rounded border border-zinc-700 px-1.5 py-0.5 text-[9px] text-zinc-300 hover:bg-zinc-800"
            >
              Clear
            </button>
          </div>
          <div className="max-h-40 overflow-y-auto space-y-0.5">
            {debugEvents.length === 0 ? (
              <p className="text-zinc-500">Waiting for playback events…</p>
            ) : (
              debugEvents.map((ev, i) => (
                <div key={`${ev.ts}-${i}`} className="break-all">
                  <span className="text-zinc-500">{ev.ts}</span>{" "}
                  <span className="text-emerald-400">{ev.step}</span>{" "}
                  <span className="text-zinc-300">{ev.detail}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

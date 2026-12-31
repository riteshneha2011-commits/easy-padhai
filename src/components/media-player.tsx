import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ExternalLink,
  FileText,
  Gauge,
  Headphones,
  Loader2,
  Pause,
  Play,
  Download,
  BookOpen,
  Layers,
  Sparkles,
  Moon,
  Timer,
  SkipBack,
  SkipForward,
  Share2,
  Info,
} from "lucide-react";
import { SITE_CONTACT } from "@/components/site-footer";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { isStorageRef, isR2Ref, resolveR2UrlClient, resolveMediaUrl } from "@/lib/storage";
import { classifyMedia, PLAYBACK_RATES, parseLessonVideos, type LessonVideo, VIDEO_KINDS } from "@/lib/media";
import { getOfflineMediaUrl } from "@/lib/offline-storage";
import { haptics } from "@/lib/haptics";
import { soundFx } from "@/lib/sound-effects";
import { trackEvent } from "@/lib/analytics";
import {
  APP_BUILD_ID,
  isPodcastDebugEnabled,
  podcastLog,
  subscribePodcastDebug,
  clearPodcastDebugEvents,
  type PodcastDebugEvent,
} from "@/lib/podcast-preload";
import { cn } from "@/lib/utils";
import { PodcastModeDialog } from "@/components/podcast-mode-dialog";
import { GlobalAudioPlayerUI } from "@/components/global-audio-player-ui";
import {
  getPodcastMode,
  setPodcastModeStorage,
  getAnnounceNext,
  setAnnounceNextStorage,
  isPodcastPromptDismissed,
  setPodcastPromptDismissed,
} from "@/lib/podcast";

type Props = {
  value?: string;
  title: string;
  kind?: "audio" | "video" | "pdf";
  lessonId?: string;
  audioUrl?: string | null;
  videoUrl?: string | null;
  pdfUrl?: string | null;
  videos?: LessonVideo[];
  /** Reports whether the student is actively watching/listening (drives study credits). */
  onActiveChange?: (active: boolean) => void;
  /** Reports when the student has listened/watched enough to verify learning (>=70% or completion). */
  onVerified?: () => void;
  /** Screen-Free Podcast Mode metadata and navigation */
  chapterId?: string;
  chapterSlug?: string;
  chapterTitle?: string;
  subjectId?: string;
  subjectName?: string;
  classLevel?: number;
  onNextTrack?: () => void;
  onPrevTrack?: () => void;
  hasNextTrack?: boolean;
  hasPrevTrack?: boolean;
  nextTrackTitle?: string;
  autoPlay?: boolean;
  /** Called ~90s before the current lecture ends (in Podcast Mode) to preload next audio. */
  onPreloadNext?: () => void;
  /** Screen-Free Podcast continuous mode toggle & credits */
  isPodcastMode?: boolean;
  onTogglePodcastMode?: (enabled: boolean) => void;
  userCredits?: number;
  signedIn?: boolean;
  durationMinutes?: number | null;
  durationSeconds?: number | null;
  onShare?: () => void;
  /** Isolated teacher preview mode: loads metadata immediately, hides guest copy, never writes student prefs. */
  previewMode?: boolean;
};


function SpeedPicker({
  rate,
  onChange,
}: {
  rate: number;
  onChange: (r: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1 sm:gap-1.5 min-w-0">
      <span className="mr-0.5 inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-muted-foreground">
        <Gauge className="size-3 sm:size-3.5" /> Speed
      </span>
      {PLAYBACK_RATES.map((r) => (
        <button
          key={r}
          type="button"
          onClick={() => onChange(r)}
          className={cn(
            "rounded-full border border-border px-2 py-0.5 sm:px-2.5 sm:py-1 text-[11px] sm:text-xs font-bold transition-colors",
            rate === r
              ? "border-primary bg-primary text-primary-foreground"
              : "bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground",
          )}
        >
          {r}×
        </button>
      ))}
    </div>
  );
}

function ActiveReporter({ onActiveChange }: { onActiveChange?: (active: boolean) => void }) {
  useEffect(() => {
    onActiveChange?.(true);
    return () => onActiveChange?.(false);
  }, [onActiveChange]);
  return null;
}

function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

function CustomAudioPlayer({
  src,
  title,
  lessonId,
  rate,
  onRateChange,
  onActiveChange,
  onVerified,
  chapterTitle,
  subjectName,
  onNextTrack,
  onPrevTrack,
  hasNextTrack,
  hasPrevTrack,
  nextTrackTitle,
  autoPlay,
  onPreloadNext,
  isPodcastMode,
  onTogglePodcastMode,
  userCredits = 0,
  signedIn = false,
  durationMinutes = null,
  durationSeconds = null,
  isLoadingUrl = false,
  onShare,
  previewMode = false,
}: {
  src: string;
  title: string;
  lessonId?: string;
  rate: number;
  onRateChange: (r: number) => void;
  onActiveChange?: (active: boolean) => void;
  onVerified?: () => void;
  chapterTitle?: string;
  subjectName?: string;
  onNextTrack?: () => void;
  onPrevTrack?: () => void;
  hasNextTrack?: boolean;
  hasPrevTrack?: boolean;
  nextTrackTitle?: string;
  autoPlay?: boolean;
  onPreloadNext?: () => void;
  isPodcastMode?: boolean;
  onTogglePodcastMode?: (enabled: boolean) => void;
  userCredits?: number;
  signedIn?: boolean;
  durationMinutes?: number | null;
  durationSeconds?: number | null;
  isLoadingUrl?: boolean;
  onShare?: () => void;
  previewMode?: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isBuffering, setIsBuffering] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Podcast Mode state (screen-free continuous listening; isolated in Teacher Preview)
  const [localPodcastMode, setLocalPodcastMode] = useState<boolean>(() =>
    previewMode ? false : (isPodcastMode ?? getPodcastMode()),
  );
  const effectivePodcastMode = isPodcastMode !== undefined ? isPodcastMode : localPodcastMode;
  const [announceNext, setAnnounceNext] = useState<boolean>(() => getAnnounceNext());
  const [showPodcastDialog, setShowPodcastDialog] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugEvents, setDebugEvents] = useState<PodcastDebugEvent[]>([]);

  useEffect(() => {
    if (!isPodcastDebugEnabled()) return;
    setDebugOpen(true);
    return subscribePodcastDebug(setDebugEvents);
  }, []);

  useEffect(() => {
    if (isPodcastMode !== undefined) {
      setLocalPodcastMode(isPodcastMode);
    }
  }, [isPodcastMode]);

  // Sleep Timer state: "off" | "15" | "30" | "45" | "end"
  const [sleepTimer, setSleepTimer] = useState<"off" | "15" | "30" | "45" | "end">("off");
  const [sleepSecondsLeft, setSleepSecondsLeft] = useState<number | null>(null);

  const currentTimeRef = useRef(0);
  const isPlayingRef = useRef(false);
  const hasTriggeredPreloadRef = useRef(false);
  const endedHandledForSrcRef = useRef<string | null>(null);

  useEffect(() => {
    hasTriggeredPreloadRef.current = false;
    endedHandledForSrcRef.current = null;
  }, [src, lessonId]);

  // Clean URL without query tokens so Supabase/R2 signature renewals don't reset playback
  const cleanSrc = src.split("?")[0];
  const lastCleanSrcRef = useRef(cleanSrc);

  const storageKey = lessonId
    ? `easypadhai_audio_pos_${lessonId}`
    : `easypadhai_audio_pos_${encodeURIComponent(cleanSrc)}`;

  const updateMediaSessionPosition = useCallback(() => {
    if (typeof window === "undefined" || !("mediaSession" in navigator)) return;
    const audio = audioRef.current;
    if (!audio) return;
    const dur = audio.duration || duration;
    const cur = audio.currentTime || 0;
    if (Number.isFinite(dur) && dur > 0 && Number.isFinite(cur) && "setPositionState" in navigator.mediaSession) {
      try {
        navigator.mediaSession.setPositionState({
          duration: Math.max(dur, 1),
          playbackRate: audio.playbackRate || rate || 1,
          position: Math.max(0, Math.min(cur, dur)),
        });
      } catch {}
    }
  }, [duration, rate]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = rate;
  }, [rate]);

  // Sleep Timer countdown interval — only ticks while audio is actually playing
  useEffect(() => {
    if (sleepTimer === "off" || sleepTimer === "end" || sleepSecondsLeft === null) return;
    if (sleepSecondsLeft <= 0) {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        setIsPlaying(false);
        isPlayingRef.current = false;
        onActiveChange?.(false);
      }
      setSleepTimer("off");
      setSleepSecondsLeft(null);
      haptics.medium();
      toast.info("Sleep Timer finished — pausing audio.");
      return;
    }

    if (!isPlaying) return;

    const timer = setInterval(() => {
      setSleepSecondsLeft((prev) => (prev !== null && prev > 0 ? prev - 1 : null));
    }, 1000);

    return () => clearInterval(timer);
  }, [sleepTimer, sleepSecondsLeft, isPlaying, onActiveChange]);

  const cycleSleepTimer = () => {
    haptics.light();
    setSleepTimer((prev) => {
      if (prev === "off") {
        setSleepSecondsLeft(15 * 60);
        toast.success("Sleep Timer: Set for 15 minutes");
        return "15";
      }
      if (prev === "15") {
        setSleepSecondsLeft(30 * 60);
        toast.success("Sleep Timer: Set for 30 minutes");
        return "30";
      }
      if (prev === "30") {
        setSleepSecondsLeft(45 * 60);
        toast.success("Sleep Timer: Set for 45 minutes");
        return "45";
      }
      if (prev === "45") {
        setSleepSecondsLeft(null);
        toast.success("Sleep Timer: Will pause at end of lecture");
        return "end";
      }
      setSleepSecondsLeft(null);
      toast.info("Sleep Timer: Turned OFF");
      return "off";
    });
  };

  // Unified auto-play / seamless track-change handler (keeps the SAME unlocked <audio> element!)
  useEffect(() => {
    if (!cleanSrc) return;
    const srcChanged = lastCleanSrcRef.current !== cleanSrc;
    if (srcChanged) {
      lastCleanSrcRef.current = cleanSrc;
      setCurrentTime(0);
      currentTimeRef.current = 0;
      setErrorMsg(null);
    }

    const audio = audioRef.current;
    if (!audio) return;

    if (!autoPlay) {
      if (srcChanged) {
        setIsPlaying(false);
        isPlayingRef.current = false;
      }
      return;
    }

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    setIsBuffering(true);
    podcastLog("autoplay:start", { lessonId, srcChanged, readyState: audio.readyState });

    const tryPlay = (attempt: number) => {
      if (cancelled) return;
      audio
        .play()
        .then(() => {
          if (cancelled) return;
          podcastLog("autoplay:resolved", { lessonId, attempt });
          setIsPlaying(true);
          isPlayingRef.current = true;
          setIsBuffering(false);
          setErrorMsg(null);
          onActiveChange?.(true);
          if ("mediaSession" in navigator) {
            navigator.mediaSession.playbackState = "playing";
          }
        })
        .catch((err) => {
          if (cancelled) return;
          const errName = (err as Error)?.name || "UnknownError";
          podcastLog("autoplay:rejected", { lessonId, attempt, errName });
          if (errName === "AbortError" && attempt < 2) {
            retryTimer = setTimeout(() => tryPlay(attempt + 1), 350);
            return;
          }
          // Never leave the user in a silent frozen state!
          setIsPlaying(false);
          isPlayingRef.current = false;
          setIsBuffering(false);
          setErrorMsg(
            errName === "NotAllowedError"
              ? "Ready for next lecture — tap Play to continue."
              : "Could not start next lecture automatically. Tap to retry.",
          );
        });
    };

    if (srcChanged) {
      audio.load();
    }

    if (audio.readyState >= 2) {
      tryPlay(1);
      return () => {
        cancelled = true;
        if (retryTimer) clearTimeout(retryTimer);
      };
    }

    const onCanPlay = () => {
      audio.removeEventListener("canplay", onCanPlay);
      tryPlay(1);
    };
    audio.addEventListener("canplay", onCanPlay);
    // Also attempt immediately on user-unlocked element (mobile browsers often allow it before canplay)
    if (audio.readyState === 0) {
      audio.load();
    }
    retryTimer = setTimeout(() => tryPlay(1), 600);

    return () => {
      cancelled = true;
      audio.removeEventListener("canplay", onCanPlay);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [cleanSrc, autoPlay, lessonId, onActiveChange]);

  // Maintain stable refs for MediaSession track actions to prevent detaching handlers on re-render
  const onNextTrackRef = useRef(onNextTrack);
  const onPrevTrackRef = useRef(onPrevTrack);
  useEffect(() => {
    onNextTrackRef.current = onNextTrack;
    onPrevTrackRef.current = onPrevTrack;
  }, [onNextTrack, onPrevTrack]);

  // Screen-Free Podcast Mode: Set MediaSession Metadata (Title, Artist, Album, Artwork)
  useEffect(() => {
    if (typeof window === "undefined" || !("mediaSession" in navigator)) return;

    try {
      const origin = window.location.origin;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title || "Audio Lecture",
        artist: "Ritesh Sir — Easy Padhai",
        album: chapterTitle || subjectName || "Easy Padhai",
        artwork: [
          { src: `${origin}/easy-padhai-mark.png`, sizes: "96x96", type: "image/png" },
          { src: `${origin}/apple-touch-icon.png`, sizes: "180x180", type: "image/png" },
          { src: `${origin}/favicon.png`, sizes: "192x192", type: "image/png" },
          { src: `${origin}/easy-padhai-mark.png`, sizes: "512x512", type: "image/png" },
        ],
      });
    } catch (e) {
      console.warn("MediaSession metadata warning:", e);
    }
  }, [title, chapterTitle, subjectName]);

  // Screen-Free Podcast Mode: Register stable MediaSession Action Handlers for lock screen & bluetooth earbuds
  useEffect(() => {
    if (typeof window === "undefined" || !("mediaSession" in navigator)) return;

    const ms = navigator.mediaSession;
    const safeSetHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {}
    };

    safeSetHandler("play", () => {
      void audioRef.current?.play();
      ms.playbackState = "playing";
    });

    safeSetHandler("pause", () => {
      audioRef.current?.pause();
      ms.playbackState = "paused";
    });

    safeSetHandler("stop", () => {
      audioRef.current?.pause();
      ms.playbackState = "paused";
    });

    safeSetHandler("seekbackward", (details) => {
      const offset = details?.seekOffset || 10;
      if (audioRef.current) {
        audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - offset);
        setCurrentTime(audioRef.current.currentTime);
        currentTimeRef.current = audioRef.current.currentTime;
        updateMediaSessionPosition();
      }
    });

    safeSetHandler("seekforward", (details) => {
      const offset = details?.seekOffset || 10;
      if (audioRef.current) {
        audioRef.current.currentTime = Math.min(audioRef.current.duration || 99999, audioRef.current.currentTime + offset);
        setCurrentTime(audioRef.current.currentTime);
        currentTimeRef.current = audioRef.current.currentTime;
        updateMediaSessionPosition();
      }
    });

    safeSetHandler("seekto", (details) => {
      if (details.seekTime != null && audioRef.current) {
        audioRef.current.currentTime = details.seekTime;
        setCurrentTime(details.seekTime);
        currentTimeRef.current = details.seekTime;
        updateMediaSessionPosition();
      }
    });

    safeSetHandler("previoustrack", () => {
      audioRef.current?.pause();
      soundFx.cancelAnnouncement();
      if (onPrevTrackRef.current) {
        onPrevTrackRef.current();
      }
    });

    safeSetHandler("nexttrack", () => {
      audioRef.current?.pause();
      soundFx.cancelAnnouncement();
      if (onNextTrackRef.current) {
        onNextTrackRef.current();
      }
    });

    return () => {};
  }, [updateMediaSessionPosition]);

  // Sync playbackState and position with MediaSession without flooding the IPC bridge
  useEffect(() => {
    if (typeof window === "undefined" || !("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    updateMediaSessionPosition();
  }, [isPlaying, updateMediaSessionPosition]);

  const handleLoadedMetadata = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (rate) {
      audio.playbackRate = rate;
    }
    setDuration(audio.duration || 0);
    setIsBuffering(false);
    setErrorMsg(null);

    // If resuming from a stream reconnect:
    if (currentTimeRef.current > 0 && Math.abs(audio.currentTime - currentTimeRef.current) > 1) {
      audio.currentTime = currentTimeRef.current;
      setCurrentTime(currentTimeRef.current);
      if (isPlayingRef.current) {
        audio.play().catch(() => {});
      }
      return;
    }

    // Otherwise restore saved progress from localStorage:
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const pos = parseFloat(saved);
        if (pos > 0 && pos < (audio.duration || 100) - 5) {
          audio.currentTime = pos;
          setCurrentTime(pos);
          currentTimeRef.current = pos;
        }
      }
    } catch {}
  };

  const handleTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const time = audio.currentTime;
    setCurrentTime(time);
    currentTimeRef.current = time;
    if (duration > 0 && time / duration >= 0.7) {
      onVerified?.();
    }
    if (
      effectivePodcastMode &&
      onPreloadNext &&
      !hasTriggeredPreloadRef.current &&
      audio.duration > 0 &&
      audio.duration - time <= 90
    ) {
      hasTriggeredPreloadRef.current = true;
      onPreloadNext();
    }
    if (Math.floor(time) % 5 === 0) {
      try {
        localStorage.setItem(storageKey, time.toString());
      } catch {}
    }
  };

  const recoverStream = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const pos = currentTimeRef.current;
    setIsBuffering(true);
    setErrorMsg("Reconnecting audio…");

    try {
      audio.load();
      if (pos > 0) {
        audio.currentTime = pos;
      }
      if (isPlayingRef.current) {
        audio.play().then(() => {
          setIsPlaying(true);
          setIsBuffering(false);
          setErrorMsg(null);
        }).catch(() => {
          setIsBuffering(false);
          setErrorMsg("Tap Play to resume");
        });
      } else {
        setIsBuffering(false);
        setErrorMsg(null);
      }
    } catch {
      setIsBuffering(false);
      setErrorMsg("Connection issue. Tap Retry.");
    }
  }, []);

  const handleAudioError = (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
    console.warn("Audio element error event:", e);
    const audio = audioRef.current;
    setIsBuffering(false);
    const pos = currentTimeRef.current;

    // Automatic stream recovery if playback was in progress
    if (pos > 0 && audio) {
      setErrorMsg("Connection hiccup. Reconnecting…");
      setTimeout(() => {
        recoverStream();
      }, 1000);
    } else {
      setErrorMsg("Audio stream interrupted. Tap to retry.");
    }
  };

  const handleEnded = () => {
    const audio = audioRef.current;
    // Guard against duplicate ended events for the same source
    if (endedHandledForSrcRef.current === cleanSrc) return;
    // Guard against premature ended event (e.g. dropped network connection mid-stream)
    if (audio && duration > 10 && audio.currentTime < duration - 4) {
      console.warn(`Stream closed prematurely at ${audio.currentTime}s of ${duration}s. Auto-recovering...`);
      recoverStream();
      return;
    }

    endedHandledForSrcRef.current = cleanSrc;
    podcastLog("ended:fired", { lessonId, title, effectivePodcastMode, hasNext: Boolean(onNextTrack) });

    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    soundFx.cancelAnnouncement();
    setIsPlaying(false);
    isPlayingRef.current = false;
    onActiveChange?.(false);
    onVerified?.();
    try {
      localStorage.removeItem(storageKey);
    } catch {}

    // 1. Sleep Timer reached end of lecture: stop playback
    if (sleepTimer === "end") {
      setSleepTimer("off");
      setSleepSecondsLeft(null);
      haptics.medium();
      toast.info("Sleep Timer reached end of lecture — pausing playback.");
      return;
    }

    // 2. Auto-Next continuous playback for Bedtime / Commute mode
    if (onNextTrack) {
      if (effectivePodcastMode) {
        haptics.light();
        const nextTitle = nextTrackTitle || "next lecture";

        // Update lock screen to show transition is happening
        if (typeof window !== "undefined" && "mediaSession" in navigator) {
          try {
            const origin = window.location.origin;
            navigator.mediaSession.metadata = new MediaMetadata({
              title: `▶ Next: ${nextTitle}`,
              artist: "Moving to next lecture...",
              album: chapterTitle || "Easy Padhai",
              artwork: [
                { src: `${origin}/easy-padhai-mark.png`, sizes: "96x96", type: "image/png" },
                { src: `${origin}/apple-touch-icon.png`, sizes: "180x180", type: "image/png" },
                { src: `${origin}/favicon.png`, sizes: "192x192", type: "image/png" },
                { src: `${origin}/easy-padhai-mark.png`, sizes: "512x512", type: "image/png" },
              ],
            });
          } catch {}
        }

        if (announceNext) {
          toast.info(`Up Next: "${nextTitle}"`, { duration: 2500 });
          soundFx.playTransitionAnnouncement(nextTitle, () => {
            onNextTrack();
          }, false);
        } else {
          onNextTrack();
        }
      } else {
        toast.info("Lesson ended. Tap Next to play the next lecture.", {
          duration: 3500,
        });
      }
    }
  };

  const stopAndSwitch = useCallback(
    (cb?: () => void) => {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      soundFx.cancelAnnouncement("stopAndSwitch");
      setIsPlaying(false);
      isPlayingRef.current = false;
      onActiveChange?.(false);
      cb?.();
    },
    [onActiveChange],
  );

  // Stop audio & cancel speech ONLY on true component unmount (NEVER on cleanSrc track change!)
  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      soundFx.cancelAnnouncement("unmount");
    };
  }, []);

  const startPlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    soundFx.cancelAnnouncement("startPlayback");
    setErrorMsg(null);
    setIsBuffering(true);

    try {
      if (audio.error || !audio.src) {
        audio.load();
        if (currentTimeRef.current > 0) {
          audio.currentTime = currentTimeRef.current;
        }
      }
      await audio.play();
      setIsPlaying(true);
      isPlayingRef.current = true;
      onActiveChange?.(true);
    } catch (err) {
      console.warn("Play error, attempting stream reload:", err);
      try {
        audio.load();
        if (currentTimeRef.current > 0) {
          audio.currentTime = currentTimeRef.current;
        }
        await audio.play();
        setIsPlaying(true);
        isPlayingRef.current = true;
        onActiveChange?.(true);
      } catch (finalErr) {
        console.error("Audio playback recovery failed:", finalErr);
        setIsPlaying(false);
        isPlayingRef.current = false;
        const code = audio.error?.code;
        const reason =
          code === 1
            ? "Playback aborted"
            : code === 2
            ? "Network error loading audio"
            : code === 3
            ? "Audio decode error"
            : code === 4
            ? "Audio format or source not supported"
            : "Playback issue";
        setErrorMsg(`${reason}. Tap to retry.`);
      }
    } finally {
      setIsBuffering(false);
    }
  };

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      isPlayingRef.current = false;
      onActiveChange?.(false);
    } else {
      // Prime mobile speechSynthesis inside user gesture so end-of-lecture announcement speaks reliably
      if (effectivePodcastMode && announceNext) {
        soundFx.primeSpeech();
      }
      await startPlayback();
    }
  };

  const handleSelectPodcastMode = (mode: "podcast" | "normal", remember: boolean) => {
    const enabled = mode === "podcast";
    setLocalPodcastMode(enabled);
    if (!previewMode) {
      setPodcastModeStorage(enabled);
      onTogglePodcastMode?.(enabled);
      if (remember) {
        setPodcastPromptDismissed(true);
      }
    }
    void startPlayback();
  };

  const togglePodcastMode = () => {
    haptics.light();
    const next = !effectivePodcastMode;
    setLocalPodcastMode(next);
    if (next && announceNext) {
      soundFx.primeSpeech();
    }
    if (!previewMode) {
      setPodcastModeStorage(next);
      onTogglePodcastMode?.(next);
    }
    if (next) {
      toast.success(
        previewMode
          ? "Preview Podcast Mode ON (does not affect student settings)."
          : "Podcast Mode ON: Continuous playback enabled.",
      );
    } else {
      toast.info(
        previewMode
          ? "Preview Podcast Mode OFF."
          : "Podcast Mode OFF: Standard playback mode active.",
      );
    }
  };

  const skip = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = Math.max(0, Math.min(audio.duration || 0, audio.currentTime + delta));
    audio.currentTime = target;
    setCurrentTime(target);
    currentTimeRef.current = target;
    updateMediaSessionPosition();
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = parseFloat(e.target.value);
    audio.currentTime = target;
    setCurrentTime(target);
    currentTimeRef.current = target;
    updateMediaSessionPosition();
  };

  return (
    <div className="rounded-2xl sm:rounded-3xl border border-border/80 bg-linear-to-b from-card to-secondary/30 p-4 sm:p-6 shadow-sm space-y-4 min-w-0 w-full overflow-hidden">
      <audio
        ref={audioRef}
        src={cleanSrc || undefined}
        preload={previewMode ? "metadata" : "none"}
        playsInline
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onError={handleAudioError}
        onEnded={handleEnded}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => {
          setIsBuffering(false);
          setIsPlaying(true);
          isPlayingRef.current = true;
          setErrorMsg(null);
          if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
        }}
        onCanPlay={() => setIsBuffering(false)}
        onPlay={() => {
          if (audioRef.current && rate) {
            audioRef.current.playbackRate = rate;
          }
          setIsPlaying(true);
          isPlayingRef.current = true;
          onActiveChange?.(true);
          trackEvent("first_lesson_play", { lesson_kind: "audio" });
          if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
          updateMediaSessionPosition();
        }}
        onPause={() => {
          setIsPlaying(false);
          isPlayingRef.current = false;
          onActiveChange?.(false);
          if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
          updateMediaSessionPosition();
        }}
      />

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
                  <Loader2 className="size-2.5 animate-spin" /> {isLoadingUrl ? "Loading lecture…" : "Buffering"}
                </span>
              )}
            </div>
            <h4 className="truncate text-sm sm:text-base font-bold text-foreground">{title || "Audio Lesson"}</h4>
          </div>
        </div>

        {/* Podcast Mode Pill Toggle & Info Trigger + Share */}
        <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-auto flex-wrap">
          {onShare && (
            <button
              type="button"
              onClick={onShare}
              title="Share this audio lecture / शेयर करें"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-2xs select-none active:scale-95 border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"
            >
              <Share2 className="size-3.5" />
              <span>Share</span>
            </button>
          )}
          <button
            type="button"
            onClick={togglePodcastMode}
            title={effectivePodcastMode ? "Podcast Mode is ON (Continuous playback)" : "Podcast Mode is OFF (Single lesson playback)"}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-2xs select-none active:scale-95 border",
              effectivePodcastMode
                ? "bg-primary text-primary-foreground border-primary shadow-xs ring-2 ring-primary/20"
                : "bg-secondary text-muted-foreground border-border hover:border-primary/40 hover:text-foreground"
            )}
          >
            <Sparkles className="size-3.5" />
            <span>Podcast: {effectivePodcastMode ? "ON" : "OFF"}</span>
          </button>
          {effectivePodcastMode && !previewMode && (
            <button
              type="button"
              onClick={() => {
                haptics.light();
                const next = !announceNext;
                setAnnounceNext(next);
                setAnnounceNextStorage(next);
                if (next) soundFx.primeSpeech();
                toast.info(next ? "Announce next lecture: ON" : "Announce next lecture: OFF");
              }}
              title="Announce next lecture title between tracks"
              className={cn(
                "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold transition-all shadow-2xs select-none active:scale-95 border",
                announceNext
                  ? "bg-primary/10 text-primary border-primary/40"
                  : "bg-secondary text-muted-foreground border-border hover:text-foreground"
              )}
            >
              <span>Announce: {announceNext ? "ON" : "OFF"}</span>
            </button>
          )}
          {!previewMode && (
            <button
              type="button"
              onClick={() => setShowPodcastDialog(true)}
              title="Podcast Mode details and settings"
              aria-label="Podcast Mode details and settings"
              className="size-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground bg-secondary/80 hover:bg-secondary border border-border transition-colors"
            >
              <Info className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <span className="font-medium">{errorMsg}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={recoverStream}
            className="h-7 rounded-full border-destructive/40 px-3 text-[11px] font-bold text-destructive hover:bg-destructive/15"
          >
            Retry audio
          </Button>
        </div>
      )}

      {/* Scrubber Progress Bar */}
      <div className="space-y-1.5 w-full">
        <input
          type="range"
          min={0}
          max={duration || 100}
          step={0.1}
          value={currentTime}
          onChange={handleSeek}
          className="h-2 w-full cursor-pointer appearance-none rounded-full bg-secondary accent-primary"
        />
        <div className="flex justify-between text-xs font-medium text-muted-foreground">
          <span>{formatTime(currentTime)}</span>
          <span>
            {duration > 0
              ? formatTime(duration)
              : durationSeconds && durationSeconds > 0
              ? formatTime(durationSeconds)
              : durationMinutes && durationMinutes > 0
              ? `~${durationMinutes} min`
              : "00:00"}
          </span>
        </div>
      </div>

      {/* Playback Controls & Speed & Sleep Timer */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pt-1 w-full">
        <div className="flex items-center justify-center sm:justify-start gap-2 sm:gap-3">
          {hasPrevTrack && onPrevTrack && (
            <button
              type="button"
              onClick={() => {
                haptics.light();
                stopAndSwitch(onPrevTrack);
              }}
              title="Previous lecture"
              className="flex size-9 items-center justify-center rounded-full bg-secondary text-muted-foreground transition-all hover:bg-primary/20 hover:text-primary active:scale-95 text-xs font-bold shrink-0"
            >
              <SkipBack className="size-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => skip(-10)}
            title="Rewind 10 seconds"
            className="flex size-9 items-center justify-center rounded-full bg-secondary text-muted-foreground transition-all hover:bg-primary/20 hover:text-primary active:scale-95 text-xs font-bold shrink-0"
          >
            -10s
          </button>

          <button
            type="button"
            onClick={togglePlay}
            title={isPlaying ? "Pause" : "Play"}
            disabled={isBuffering}
            className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md transition-all hover:scale-105 active:scale-95 shrink-0 disabled:opacity-80"
          >
            {isBuffering ? (
              <Loader2 className="size-6 animate-spin" />
            ) : isPlaying ? (
              <Pause className="size-6 fill-current" />
            ) : (
              <Play className="size-6 ml-0.5 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={() => skip(10)}
            title="Forward 10 seconds"
            className="flex size-9 items-center justify-center rounded-full bg-secondary text-muted-foreground transition-all hover:bg-primary/20 hover:text-primary active:scale-95 text-xs font-bold shrink-0"
          >
            +10s
          </button>

          {hasNextTrack && onNextTrack && (
            <button
              type="button"
              onClick={() => {
                haptics.light();
                if (effectivePodcastMode && announceNext && nextTrackTitle) {
                  stopAndSwitch(() => {
                    soundFx.playTransitionAnnouncement(nextTrackTitle, () => {
                      onNextTrack();
                    }, false);
                  });
                } else {
                  stopAndSwitch(onNextTrack);
                }
              }}
              title="Next lecture"
              className="flex size-9 items-center justify-center rounded-full bg-secondary text-muted-foreground transition-all hover:bg-primary/20 hover:text-primary active:scale-95 text-xs font-bold shrink-0"
            >
              <SkipForward className="size-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2">
          {/* Sleep Timer Button */}
          <button
            type="button"
            onClick={cycleSleepTimer}
            title="Bedtime Sleep Timer (Tap to cycle: 15m, 30m, 45m, End of Lecture, Off)"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold transition-all shadow-2xs select-none active:scale-95",
              sleepTimer !== "off"
                ? "border-indigo-500/60 bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 ring-2 ring-indigo-500/30"
                : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground",
            )}
          >
            <Moon className={cn("size-3.5", sleepTimer !== "off" && "text-indigo-500 fill-indigo-500/30")} />
            <span>
              {sleepTimer === "off"
                ? "Sleep Timer"
                : sleepTimer === "end"
                ? "End"
                : sleepSecondsLeft !== null
                ? `${Math.floor(sleepSecondsLeft / 60)}:${(sleepSecondsLeft % 60).toString().padStart(2, "0")}`
                : `${sleepTimer}m`}
            </span>
          </button>

          <SpeedPicker rate={rate} onChange={onRateChange} />
        </div>
      </div>

      {/* AI Voice Disclosure at the point of listening */}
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

      {/* On-screen Podcast Debug Panel (enabled only with ?podcast_debug=1 or localStorage ep_podcast_debug=1) */}
      {debugOpen && (
        <div className="rounded-xl border border-amber-500/40 bg-zinc-950 text-zinc-100 p-3 text-[10px] font-mono space-y-1.5">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-1">
            <span className="font-bold text-amber-300">
              Podcast Debug · {APP_BUILD_ID} · P:{effectivePodcastMode ? "ON" : "OFF"} · A:{announceNext ? "ON" : "OFF"}
            </span>
            <button
              type="button"
              onClick={clearPodcastDebugEvents}
              className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] text-zinc-200 hover:bg-zinc-700"
            >
              Clear
            </button>
          </div>
          {debugEvents.length === 0 ? (
            <p className="text-zinc-400">Tap Play or finish a lecture to capture events…</p>
          ) : (
            <div className="max-h-40 overflow-y-auto space-y-0.5">
              {debugEvents.map((ev, i) => (
                <div key={`${ev.ts}-${i}`} className="break-all leading-snug">
                  <span className="text-zinc-500">{ev.ts}</span>{" "}
                  <span className="text-emerald-300 font-semibold">{ev.step}</span>
                  {ev.detail ? <span className="text-zinc-300"> {ev.detail}</span> : null}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!previewMode && (
        <PodcastModeDialog
          open={showPodcastDialog}
          onOpenChange={setShowPodcastDialog}
          onSelectMode={handleSelectPodcastMode}
          userCredits={userCredits}
          signedIn={signedIn}
        />
      )}
    </div>
  );
}

/** Plays external links (YouTube/Vimeo/Drive/direct files) or uploaded storage files, with offline IndexedDB sandbox support. */
function SingleMediaPlayer({
  value,
  title,
  kind,
  lessonId,
  onActiveChange,
  onVerified,
  chapterId,
  chapterSlug,
  chapterTitle,
  subjectId,
  subjectName,
  classLevel,
  onNextTrack,
  onPrevTrack,
  hasNextTrack,
  hasPrevTrack,
  nextTrackTitle,
  autoPlay,
  onPreloadNext,
  isPodcastMode,
  onTogglePodcastMode,
  userCredits,
  signedIn,
  durationMinutes,
  durationSeconds,
  onShare,
  previewMode = false,
}: {
  value: string;
  title: string;
  kind: "audio" | "video" | "pdf";
  lessonId?: string;
  onActiveChange?: (active: boolean) => void;
  onVerified?: () => void;
  chapterId?: string;
  chapterSlug?: string;
  chapterTitle?: string;
  subjectId?: string;
  subjectName?: string;
  classLevel?: number;
  onNextTrack?: () => void;
  onPrevTrack?: () => void;
  hasNextTrack?: boolean;
  hasPrevTrack?: boolean;
  nextTrackTitle?: string;
  autoPlay?: boolean;
  onPreloadNext?: () => void;
  isPodcastMode?: boolean;
  onTogglePodcastMode?: (enabled: boolean) => void;
  userCredits?: number;
  signedIn?: boolean;
  durationMinutes?: number | null;
  durationSeconds?: number | null;
  onShare?: () => void;
  previewMode?: boolean;
}) {
  const isR2 = isR2Ref(value);
  const stored = isStorageRef(value) || isR2;
  const [url, setUrl] = useState<string | null>(
    isR2 ? resolveR2UrlClient(value) : stored ? null : value,
  );
  const [failed, setFailed] = useState(false);
  const [isOfflineSource, setIsOfflineSource] = useState(false);
  const [rate, setRateState] = useState<number>(() => {
    if (previewMode || typeof window === "undefined") return 1;
    try {
      const saved = localStorage.getItem("easypadhai_playback_rate");
      if (saved) {
        const parsed = parseFloat(saved);
        if (PLAYBACK_RATES.includes(parsed)) return parsed;
      }
    } catch {}
    return 1;
  });

  const setRate = useCallback(
    (newRate: number) => {
      setRateState(newRate);
      if (!previewMode && typeof window !== "undefined") {
        try {
          localStorage.setItem("easypadhai_playback_rate", newRate.toString());
        } catch {}
      }
    },
    [previewMode],
  );
  const [isCheckingOffline, setIsCheckingOffline] = useState(() =>
    Boolean(lessonId && !value && (kind === "audio" || kind === "pdf")),
  );
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);

  // Active reading timer for PDF notes (25s active viewing verifies learning)
  useEffect(() => {
    if (kind !== "pdf" || !onVerified) return;
    let readingSeconds = 0;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        readingSeconds += 1;
        if (readingSeconds >= 25) {
          onVerified();
          clearInterval(interval);
        }
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [kind, onVerified]);

  useEffect(() => {
    let alive = true;

    // Direct external URL available immediately
    if (!stored && value) {
      setUrl(value);
      setIsOfflineSource(false);
      setFailed(false);
      setIsCheckingOffline(false);
      return;
    }

    const checkOfflineFirst = async () => {
      if (lessonId && (kind === "audio" || kind === "pdf")) {
        try {
          const offlineUrl = await getOfflineMediaUrl(lessonId, kind);
          if (offlineUrl && alive) {
            setUrl(offlineUrl);
            setIsOfflineSource(true);
            setFailed(false);
            setIsCheckingOffline(false);
            return true;
          }
        } catch {
          // offline lookup failed or not available
        }
      }
      if (alive) {
        setIsCheckingOffline(false);
      }
      return false;
    };

    void checkOfflineFirst().then((hasOffline) => {
      if (hasOffline || !alive) return;

      if (!value) {
        setUrl(null);
        return;
      }

      if (!stored) {
        setUrl(value);
        setIsOfflineSource(false);
        setFailed(false);
        return;
      }

      setUrl(null);
      setFailed(false);
      resolveMediaUrl(value).then(async (resolved) => {
        if (!alive) return;
        if (resolved) {
          setUrl(resolved);
          setIsOfflineSource(false);
        } else {
          // If network failed, attempt to find offline blob
          if (lessonId) {
            const fallbackOffline = await getOfflineMediaUrl(lessonId, kind === "pdf" ? "pdf" : "audio");
            if (fallbackOffline && alive) {
              setUrl(fallbackOffline);
              setIsOfflineSource(true);
              return;
            }
          }
          setFailed(true);
        }
      });
    });

    return () => {
      alive = false;
    };
  }, [value, stored, lessonId, kind]);

  useEffect(() => {
    if (mediaRef.current) mediaRef.current.playbackRate = rate;
  }, [rate, url]);

  if (!value && !url) {
    if (isCheckingOffline) {
      return (
        <p className="flex items-center gap-2 text-sm text-muted-foreground py-4">
          <Loader2 className="size-4 animate-spin" /> Loading offline media…
        </p>
      );
    }
    return (
      <div className="rounded-2xl border border-border/80 bg-secondary/30 p-6 text-center text-sm text-muted-foreground">
        {kind === "video"
          ? "No video lecture attached to this lesson."
          : kind === "audio"
            ? "No audio lecture attached to this lesson."
            : "No document or notes file attached to this lesson."}
      </div>
    );
  }

  if (failed) {
    return (
      <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-center">
        <p className="text-sm font-semibold text-destructive">Could not load media</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Sign in or download this lesson when connected to internet for offline playback.
        </p>
      </div>
    );
  }

  if (kind === "audio") {
    if (!previewMode) {
      return (
        <GlobalAudioPlayerUI
          src={url || ""}
          isLoadingUrl={!url && Boolean(value)}
          title={title}
          lessonId={lessonId}
          chapterId={chapterId}
          chapterSlug={chapterSlug}
          chapterTitle={chapterTitle}
          subjectId={subjectId}
          subjectName={subjectName}
          classLevel={classLevel}
          durationMinutes={durationMinutes}
          durationSeconds={durationSeconds}
          autoPlay={autoPlay}
          hasNextTrack={hasNextTrack}
          hasPrevTrack={hasPrevTrack}
          nextTrackTitle={nextTrackTitle}
          onNextTrack={onNextTrack}
          onPrevTrack={onPrevTrack}
          onVerified={onVerified}
          onActiveChange={onActiveChange}
          onPreloadNext={onPreloadNext}
          onTogglePodcastMode={onTogglePodcastMode}
          onShare={onShare}
        />
      );
    }
    return (
      <CustomAudioPlayer
        src={url || ""}
        isLoadingUrl={!url && Boolean(value)}
        title={title}
        lessonId={lessonId}
        rate={rate}
        onRateChange={setRate}
        onActiveChange={onActiveChange}
        onVerified={onVerified}
        chapterTitle={chapterTitle}
        subjectName={subjectName}
        onNextTrack={onNextTrack}
        onPrevTrack={onPrevTrack}
        hasNextTrack={hasNextTrack}
        hasPrevTrack={hasPrevTrack}
        nextTrackTitle={nextTrackTitle}
        autoPlay={autoPlay}
        onPreloadNext={onPreloadNext}
        isPodcastMode={isPodcastMode}
        onTogglePodcastMode={onTogglePodcastMode}
        userCredits={userCredits}
        signedIn={signedIn}
        durationMinutes={durationMinutes}
        durationSeconds={durationSeconds}
        onShare={onShare}
        previewMode={previewMode}
      />
    );
  }

  if (!url) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading media…
      </p>
    );
  }

  const source = isOfflineSource
    ? kind === "pdf"
      ? ({ mode: "pdf-embed", src: url, directUrl: url } as const)
      : ({ mode: "native", src: url } as const)
    : stored
      ? kind === "pdf"
        ? ({ mode: "pdf-embed", src: url, directUrl: url } as const)
        : ({ mode: "native", src: url } as const)
      : classifyMedia(url, kind);


  if (source.mode === "pdf-embed" || kind === "pdf") {
    const pdfSrc = source.mode === "pdf-embed" ? source.src : url;
    const directSrc = source.mode === "pdf-embed" ? source.directUrl : url;
    const isBlobUrl = Boolean(directSrc?.startsWith("blob:"));
    const embedUrl =
      pdfSrc &&
      pdfSrc.startsWith("http") &&
      !pdfSrc.includes("drive.google.com") &&
      !pdfSrc.includes("docs.google.com")
        ? `https://docs.google.com/viewer?url=${encodeURIComponent(pdfSrc)}&embedded=true`
        : pdfSrc;

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
            <FileText className="size-4 text-primary" />
            <span className="truncate max-w-[200px] sm:max-w-md font-semibold text-foreground">
              {title || "PDF Notes"}
            </span>
            {isOfflineSource && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                100% Offline
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2">
            {directSrc && (
              <Button asChild size="sm" variant="outline" className="h-8 text-xs gap-1.5 rounded-xl font-semibold" onClick={() => onVerified?.()}>
                <a href={directSrc} download={`${title || "Lesson-Notes"}.pdf`}>
                  <Download className="size-3.5" /> Save to Device
                </a>
              </Button>
            )}
            {directSrc && (
              <Button asChild size="sm" variant="ghost" className="h-8 text-xs gap-1.5 text-muted-foreground hover:text-foreground" onClick={() => onVerified?.()}>
                <a href={directSrc} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-3.5" /> Fullscreen
                </a>
              </Button>
            )}
          </div>
        </div>

        <div className="w-full h-[72vh] min-h-[460px] overflow-hidden rounded-2xl border bg-background shadow-sm relative flex flex-col items-center justify-center">
          {isBlobUrl ? (
            <>
              {/* Desktop native PDF reader embed */}
              <object
                data={directSrc}
                type="application/pdf"
                className="size-full hidden sm:block"
              >
                <iframe
                  src={embedUrl}
                  title={title || "PDF Document"}
                  className="size-full border-0"
                  allow="fullscreen"
                />
              </object>

              {/* Mobile friendly offline card (mobile browsers block blob iframes) */}
              <div className="sm:hidden flex flex-col items-center justify-center p-6 text-center space-y-4 max-w-sm">
                <div className="size-16 rounded-3xl bg-primary/10 text-primary flex items-center justify-center shadow-xs">
                  <FileText className="size-8" />
                </div>
                <div className="space-y-1.5">
                  <h4 className="font-bold text-base text-foreground leading-snug">
                    {title || "PDF Notes"}
                  </h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Your offline PDF notes are ready. Tap below to read comfortably in fullscreen or open in your device's PDF reader.
                  </p>
                </div>
                <div className="flex flex-col w-full gap-2.5 pt-1">
                  <Button asChild size="lg" className="rounded-full shadow-glow font-bold gap-2 w-full" onClick={() => onVerified?.()}>
                    <a href={directSrc} target="_blank" rel="noreferrer">
                      <BookOpen className="size-4" /> Open Fullscreen Reader
                    </a>
                  </Button>
                  <Button asChild variant="outline" size="sm" className="rounded-full font-semibold gap-1.5 w-full" onClick={() => onVerified?.()}>
                    <a href={directSrc} download={`${title || "Lesson-Notes"}.pdf`}>
                      <Download className="size-3.5" /> Save PDF File
                    </a>
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <iframe
              src={embedUrl}
              title={title || "PDF Document"}
              className="size-full border-0"
              allow="fullscreen"
            />
          )}
        </div>
      </div>
    );
  }

  if (source.mode === "iframe") {
    const isAudioEmbed = kind === "audio";
    return (
      <div className="space-y-2">
        {kind !== "pdf" && (
          <ActiveReporter
            onActiveChange={(active) => {
              onActiveChange?.(active);
              if (active) {
                const timer = setTimeout(() => {
                  onVerified?.();
                }, 45000);
                return () => clearTimeout(timer);
              }
            }}
          />
        )}
        <div
          className={cn(
            "w-full overflow-hidden rounded-2xl bg-secondary",
            kind === "pdf" ? "h-[72vh] min-h-[500px]" : isAudioEmbed ? "aspect-video sm:aspect-[16/7]" : "aspect-video",
          )}
        >
          <iframe
            src={source.src}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            className="size-full border-0"
          />
        </div>
        <p className="text-xs text-muted-foreground flex items-center justify-between">
          <span>
            Playing via {source.provider === "youtube" ? "YouTube" : source.provider === "drive" ? "Google Drive" : source.provider === "vimeo" ? "Vimeo" : "Player"}.
          </span>
          <a href={url} target="_blank" rel="noreferrer" className="font-semibold underline ml-2">
            Open in new tab
          </a>
        </p>
      </div>
    );
  }


  return (
    <div className="space-y-3">
      <div className="aspect-video w-full overflow-hidden rounded-2xl bg-secondary">
        <video
          ref={mediaRef as React.RefObject<HTMLVideoElement>}
          controls
          playsInline
          src={source.src}
          className="size-full"
          onPlay={() => onActiveChange?.(true)}
          onPause={() => onActiveChange?.(false)}
          onTimeUpdate={(e) => {
            const vid = e.currentTarget;
            if (vid.duration > 0 && vid.currentTime / vid.duration >= 0.7) {
              onVerified?.();
            }
          }}
          onEnded={() => {
            onActiveChange?.(false);
            onVerified?.();
          }}
          onLoadedMetadata={(e) => {
            e.currentTarget.playbackRate = rate;
          }}
        />
      </div>
      <SpeedPicker rate={rate} onChange={setRate} />
    </div>
  );
}

/**
 * Universal media player with support for:
 * - Single or Multi-Video playlists (Cinematic 3D, Detailed Explainer, Solved PYQs)
 * - Interactive video module switcher pills
 * - Audio speech players and PDF interactive readers
 */
export function MediaPlayer({
  value: rawValue,
  title,
  kind: rawKind,
  lessonId,
  audioUrl,
  videoUrl,
  pdfUrl,
  videos,
  onActiveChange,
  onVerified,
  chapterId,
  chapterSlug,
  chapterTitle,
  subjectId,
  subjectName,
  classLevel,
  onNextTrack,
  onPrevTrack,
  hasNextTrack,
  hasPrevTrack,
  nextTrackTitle,
  autoPlay,
  onPreloadNext,
  isPodcastMode,
  onTogglePodcastMode,
  userCredits,
  signedIn,
  durationMinutes,
  durationSeconds,
  onShare,
  previewMode = false,
}: Props) {
  const effectiveKind: "audio" | "video" | "pdf" =
    rawKind || (videoUrl ? "video" : audioUrl ? "audio" : pdfUrl ? "pdf" : "video");

  const effectiveValue =
    rawValue !== undefined
      ? rawValue
      : effectiveKind === "video"
      ? (videoUrl ?? "")
      : effectiveKind === "audio"
      ? (audioUrl ?? "")
      : (pdfUrl ?? "");

  const videoList: LessonVideo[] = useMemo(() => {
    if (effectiveKind !== "video") return [];
    if (videos && videos.length > 0) return videos;
    return parseLessonVideos(effectiveValue);
  }, [effectiveKind, videos, effectiveValue]);

  const [activeVideoIdx, setActiveVideoIdx] = useState(0);

  // Multi-video view: render playlist selector pills on top of player
  if (effectiveKind === "video" && videoList.length > 1) {
    const safeIdx = Math.min(activeVideoIdx, videoList.length - 1);
    const currentVid = videoList[safeIdx] || videoList[0];
    const currentMeta = VIDEO_KINDS.find((k) => k.id === currentVid.kind) || VIDEO_KINDS[0];

    return (
      <div className="space-y-3.5">
        {/* Multi-Video Selector Bar */}
        <div className="rounded-2xl border border-border/80 bg-secondary/30 p-2.5 sm:p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
              <Layers className="size-3.5 text-primary" />
              <span>Available Video Modules ({videoList.length})</span>
            </div>
            <span className="text-[11px] text-muted-foreground font-medium">
              Select module to watch:
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {videoList.map((vid, idx) => {
              const isSelected = idx === safeIdx;
              const meta = VIDEO_KINDS.find((k) => k.id === vid.kind) || VIDEO_KINDS[0];
              return (
                <button
                  key={vid.id || idx}
                  type="button"
                  onClick={() => setActiveVideoIdx(idx)}
                  className={cn(
                    "group inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all shrink-0 cursor-pointer select-none",
                    isSelected
                      ? "bg-primary text-primary-foreground shadow-xs font-semibold ring-2 ring-primary/20 scale-[1.01]"
                      : "bg-background hover:bg-card text-foreground border border-border/70 hover:border-primary/50"
                  )}
                >
                  <span>{meta.icon}</span>
                  <span>{vid.title || `Video ${idx + 1}`}</span>
                  {vid.duration && (
                    <span
                      className={cn(
                        "text-[10px] px-1.5 py-0.2 rounded-full font-normal",
                        isSelected
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {vid.duration}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Video Module Title Header */}
        <div className="flex items-center justify-between text-xs px-1 text-muted-foreground">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <span>{currentMeta.icon}</span>
            <span>{currentVid.title || "Video Lecture"}</span>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-normal">
              ({currentMeta.label})
            </span>
          </div>
          <span className="text-[11px] bg-secondary/80 px-2 py-0.5 rounded-md font-medium">
            Part {safeIdx + 1} of {videoList.length}
          </span>
        </div>

        {/* Player Instance */}
        <SingleMediaPlayer
          key={`multivid-${safeIdx}-${currentVid.url}`}
          value={currentVid.url}
          title={`${title} · ${currentVid.title}`}
          kind="video"
          lessonId={lessonId}
          onActiveChange={onActiveChange}
          onVerified={onVerified}
        />
      </div>
    );
  }

  // Single video or audio or pdf:
  const singleValue =
    effectiveKind === "video" && videoList.length === 1 ? videoList[0].url : effectiveValue;

  return (
    <SingleMediaPlayer
      value={singleValue}
      title={title}
      kind={effectiveKind}
      lessonId={lessonId}
      onActiveChange={onActiveChange}
      onVerified={onVerified}
      chapterId={chapterId}
      chapterSlug={chapterSlug}
      chapterTitle={chapterTitle}
      subjectId={subjectId}
      subjectName={subjectName}
      classLevel={classLevel}
      onNextTrack={onNextTrack}
      onPrevTrack={onPrevTrack}
      hasNextTrack={hasNextTrack}
      hasPrevTrack={hasPrevTrack}
      nextTrackTitle={nextTrackTitle}
      autoPlay={autoPlay}
      onPreloadNext={onPreloadNext}
      isPodcastMode={isPodcastMode}
      onTogglePodcastMode={onTogglePodcastMode}
      userCredits={userCredits}
      signedIn={signedIn}
      durationMinutes={durationMinutes}
      durationSeconds={durationSeconds}
      onShare={onShare}
      previewMode={previewMode}
    />
  );
}

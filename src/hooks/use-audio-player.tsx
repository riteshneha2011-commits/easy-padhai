import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { haptics } from "@/lib/haptics";
import { soundFx } from "@/lib/sound-effects";
import { trackEvent } from "@/lib/analytics";
import { podcastLog } from "@/lib/podcast-preload";
import {
  getPodcastMode,
  setPodcastModeStorage,
  getAnnounceNext,
  setAnnounceNextStorage,
} from "@/lib/podcast";
import {
  clearAudioPosition,
  getSavedAudioPosition,
  saveAudioPosition,
  saveLastStudy,
} from "@/lib/last-study";

export type ActiveAudioTrack = {
  lessonId: string;
  src: string;
  cleanSrc: string;
  title: string;
  chapterSlug?: string;
  chapterId?: string;
  chapterTitle?: string;
  subjectId?: string;
  subjectName?: string;
  classLevel?: number;
  durationMinutes?: number | null;
  durationSeconds?: number | null;
  hasNextTrack?: boolean;
  hasPrevTrack?: boolean;
  nextTrackTitle?: string;
  prevTrackTitle?: string;
};

export type AudioCallbacks = {
  onNextTrack?: () => void;
  onPrevTrack?: () => void;
  onVerified?: () => void;
  onActiveChange?: (active: boolean) => void;
  onPreloadNext?: () => void;
};

export type ResumeOffer = {
  lessonId: string;
  position: number;
};

export type SleepTimerMode = "off" | "15" | "30" | "45" | "end";

type AudioContextValue = {
  track: ActiveAudioTrack | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  rate: number;
  errorMsg: string | null;
  resumeOffer: ResumeOffer | null;
  isPodcastMode: boolean;
  announceNext: boolean;
  sleepTimer: SleepTimerMode;
  sleepSecondsLeft: number | null;
  loadTrack: (
    nextTrack: ActiveAudioTrack,
    opts?: { autoPlay?: boolean; continuation?: boolean },
  ) => void;
  play: () => Promise<void>;
  pause: () => void;
  togglePlay: () => Promise<void>;
  seek: (seconds: number) => void;
  skip: (delta: number) => void;
  setRate: (rate: number) => void;
  acceptResume: () => Promise<void>;
  dismissResume: () => void;
  setPodcastMode: (enabled: boolean) => void;
  setAnnounceNext: (enabled: boolean) => void;
  cycleSleepTimer: () => void;
  recoverStream: () => void;
  close: () => void;
  registerCallbacks: (lessonId: string, cbs: AudioCallbacks) => () => void;
  triggerNext: () => void;
  triggerPrev: () => void;
};

const AudioPlayerContext = createContext<AudioContextValue | null>(null);

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const userIdRef = useRef<string | null>(user?.id ?? null);
  useEffect(() => {
    userIdRef.current = user?.id ?? null;
  }, [user?.id]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [track, setTrack] = useState<ActiveAudioTrack | null>(null);
  const trackRef = useRef<ActiveAudioTrack | null>(null);
  useEffect(() => {
    trackRef.current = track;
  }, [track]);

  const [isPlaying, setIsPlaying] = useState(false);
  const isPlayingRef = useRef(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const currentTimeRef = useRef(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRateState] = useState<number>(() => {
    if (typeof window === "undefined") return 1;
    try {
      const saved = parseFloat(localStorage.getItem("easypadhai_playback_rate") || "1");
      return Number.isFinite(saved) && saved >= 0.5 && saved <= 3 ? saved : 1;
    } catch {
      return 1;
    }
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resumeOffer, setResumeOffer] = useState<ResumeOffer | null>(null);
  const [isPodcastMode, setIsPodcastModeState] = useState<boolean>(() =>
    typeof window !== "undefined" ? getPodcastMode() : false,
  );
  const isPodcastModeRef = useRef(isPodcastMode);
  useEffect(() => {
    isPodcastModeRef.current = isPodcastMode;
  }, [isPodcastMode]);

  const [announceNext, setAnnounceNextState] = useState<boolean>(() =>
    typeof window !== "undefined" ? getAnnounceNext() : true,
  );
  const announceNextRef = useRef(announceNext);
  useEffect(() => {
    announceNextRef.current = announceNext;
  }, [announceNext]);

  const [sleepTimer, setSleepTimer] = useState<SleepTimerMode>("off");
  const [sleepSecondsLeft, setSleepSecondsLeft] = useState<number | null>(null);

  const callbacksMapRef = useRef<Map<string, AudioCallbacks>>(new Map());
  const playedAnalyticsRef = useRef<Set<string>>(new Set());
  const hasTriggeredPreloadRef = useRef(false);
  const endedHandledForSrcRef = useRef<string | null>(null);
  const pendingResumeSeekRef = useRef<number | null>(null);
  const lastSavedSecRef = useRef<number>(-1);
  const pendingAutoPlayRef = useRef<boolean>(false);
  const expectAutoAdvanceUntilRef = useRef<number>(0);
  const retryCountRef = useRef<number>(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isAnnouncingRef = useRef<boolean>(false);
  const onAnnounceDoneRef = useRef<(() => void) | null>(null);
  const announceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const MAX_STREAM_RETRIES = 3;

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const clearAnnounceState = useCallback(() => {
    if (announceTimeoutRef.current) {
      clearTimeout(announceTimeoutRef.current);
      announceTimeoutRef.current = null;
    }
    isAnnouncingRef.current = false;
    onAnnounceDoneRef.current = null;
  }, []);

  const finishAnnouncement = useCallback(
    (reason: string) => {
      if (!isAnnouncingRef.current && !onAnnounceDoneRef.current) return;
      const done = onAnnounceDoneRef.current;
      clearAnnounceState();
      podcastLog("announce:mp3-done", { reason });
      done?.();
    },
    [clearAnnounceState],
  );

  const playAnnouncementThen = useCallback(
    (onDone: () => void, isChapter = false) => {
      const audio = audioRef.current;
      if (!audio) {
        podcastLog("announce:no-audio-el");
        onDone();
        return;
      }
      clearAnnounceState();
      const clip = isChapter ? "/audio/next-chapter.mp3" : "/audio/next-lecture.mp3";
      isAnnouncingRef.current = true;
      onAnnounceDoneRef.current = onDone;
      expectAutoAdvanceUntilRef.current = Date.now() + 25_000;
      podcastLog("announce:mp3-start", { clip, isChapter });

      announceTimeoutRef.current = setTimeout(() => {
        finishAnnouncement("watchdog-4500ms");
      }, 4500);

      try {
        audio.pause();
        audio.src = clip;
        audio.playbackRate = 1;
        audio.load();
        audio.play().catch((err) => {
          const errName = (err as Error)?.name || "UnknownError";
          podcastLog("announce:mp3-play-err", { errName });
          if (errName === "AbortError") return; // will finish via canplay/ended/watchdog
          // Fallback: proceed straight to next lecture without blocking
          finishAnnouncement(`play-err:${errName}`);
        });
      } catch (err) {
        podcastLog("announce:mp3-exception", { error: String(err) });
        finishAnnouncement("exception");
      }
    },
    [clearAnnounceState, finishAnnouncement],
  );

  const getActiveCallbacks = useCallback((): AudioCallbacks => {
    const t = trackRef.current;
    if (!t) return {};
    return callbacksMapRef.current.get(t.lessonId) ?? {};
  }, []);

  const persistCurrentPosition = useCallback((force = false) => {
    if (isAnnouncingRef.current) return;
    const t = trackRef.current;
    const audio = audioRef.current;
    if (!t || !audio) return;
    const pos = audio.currentTime || currentTimeRef.current || 0;
    if (!force && Math.abs(pos - lastSavedSecRef.current) < 3) return;
    if (pos > 0 && (audio.duration ? pos < audio.duration - 5 : true)) {
      lastSavedSecRef.current = pos;
      saveAudioPosition(t.lessonId, pos, userIdRef.current);
      if (t.chapterSlug && t.chapterId) {
        saveLastStudy({
          userId: userIdRef.current,
          slug: t.chapterSlug,
          chapterId: t.chapterId,
          chapterTitle: t.chapterTitle || "",
          subjectId: t.subjectId,
          subjectName: t.subjectName,
          classLevel: t.classLevel,
          lessonId: t.lessonId,
          lessonTitle: t.title,
          positionSeconds: Math.floor(pos),
          updatedAt: Date.now(),
        });
      }
    }
  }, []);

  // Save position on tab hide / page unload
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onHide = () => persistCurrentPosition(true);
    const onVis = () => {
      if (document.visibilityState === "hidden") persistCurrentPosition(true);
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onHide);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onHide);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [persistCurrentPosition]);

  const updateMediaSessionPosition = useCallback(() => {
    if (typeof window === "undefined" || !("mediaSession" in navigator)) return;
    const audio = audioRef.current;
    if (!audio) return;
    const dur = audio.duration || 0;
    const cur = audio.currentTime || 0;
    if (
      Number.isFinite(dur) &&
      dur > 0 &&
      Number.isFinite(cur) &&
      "setPositionState" in navigator.mediaSession
    ) {
      try {
        navigator.mediaSession.setPositionState({
          duration: Math.max(dur, 1),
          playbackRate: audio.playbackRate || 1,
          position: Math.max(0, Math.min(cur, dur)),
        });
      } catch {}
    }
  }, []);

  const setRate = useCallback((r: number) => {
    setRateState(r);
    if (audioRef.current) {
      audioRef.current.playbackRate = r;
    }
    try {
      localStorage.setItem("easypadhai_playback_rate", String(r));
    } catch {}
  }, []);

  const setPodcastMode = useCallback((enabled: boolean) => {
    setIsPodcastModeState(enabled);
    setPodcastModeStorage(enabled);
  }, []);

  const setAnnounceNext = useCallback((enabled: boolean) => {
    setAnnounceNextState(enabled);
    setAnnounceNextStorage(enabled);
  }, []);

  const cycleSleepTimer = useCallback(() => {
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
  }, []);

  // Sleep Timer countdown interval — only ticks while audio is playing
  useEffect(() => {
    if (sleepTimer === "off" || sleepTimer === "end" || sleepSecondsLeft === null) return;
    if (sleepSecondsLeft <= 0) {
      audioRef.current?.pause();
      setIsPlaying(false);
      isPlayingRef.current = false;
      getActiveCallbacks().onActiveChange?.(false);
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
  }, [sleepTimer, sleepSecondsLeft, isPlaying, getActiveCallbacks]);

  const registerCallbacks = useCallback((lessonId: string, cbs: AudioCallbacks) => {
    callbacksMapRef.current.set(lessonId, cbs);
    return () => {
      callbacksMapRef.current.delete(lessonId);
    };
  }, []);

  const play = useCallback(async () => {
    const audio = audioRef.current;
    const t = trackRef.current;
    if (!audio || !t) return;
    soundFx.cancelAnnouncement("play");
    setErrorMsg(null);
    setIsBuffering(true);
    try {
      if (audio.error || !audio.src) {
        audio.src = t.cleanSrc;
        audio.load();
        if (currentTimeRef.current > 0) {
          audio.currentTime = currentTimeRef.current;
        }
      }
      audio.playbackRate = rate;
      await audio.play();
      setIsPlaying(true);
      isPlayingRef.current = true;
      getActiveCallbacks().onActiveChange?.(true);
    } catch (err) {
      const errName = (err as Error)?.name || "UnknownError";
      if (errName === "AbortError") {
        setIsBuffering(false);
        return;
      }
      try {
        audio.load();
        if (currentTimeRef.current > 0) audio.currentTime = currentTimeRef.current;
        await audio.play();
        setIsPlaying(true);
        isPlayingRef.current = true;
        getActiveCallbacks().onActiveChange?.(true);
      } catch {
        setIsPlaying(false);
        isPlayingRef.current = false;
        setErrorMsg(
          errName === "NotAllowedError"
            ? "Tap Play to start audio."
            : "Audio stream interrupted. Tap Retry.",
        );
      }
    } finally {
      setIsBuffering(false);
    }
  }, [rate, getActiveCallbacks]);

  const pause = useCallback(() => {
    persistCurrentPosition(true);
    audioRef.current?.pause();
    setIsPlaying(false);
    isPlayingRef.current = false;
    getActiveCallbacks().onActiveChange?.(false);
  }, [persistCurrentPosition, getActiveCallbacks]);

  const togglePlay = useCallback(async () => {
    if (isPlayingRef.current) {
      pause();
    } else {
      if (isPodcastModeRef.current && announceNextRef.current) {
        soundFx.primeSpeech();
      }
      await play();
    }
  }, [pause, play]);

  const seek = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const max = audio.duration || duration || 99999;
      const target = Math.max(0, Math.min(max, seconds));
      audio.currentTime = target;
      setCurrentTime(target);
      currentTimeRef.current = target;
      persistCurrentPosition(true);
      updateMediaSessionPosition();
    },
    [duration, persistCurrentPosition, updateMediaSessionPosition],
  );

  const skip = useCallback(
    (delta: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      seek((audio.currentTime || currentTimeRef.current || 0) + delta);
    },
    [seek],
  );

  const close = useCallback(() => {
    persistCurrentPosition(true);
    clearRetryTimer();
    clearAnnounceState();
    retryCountRef.current = 0;
    pendingAutoPlayRef.current = false;
    expectAutoAdvanceUntilRef.current = 0;
    soundFx.cancelAnnouncement("close");
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    setIsPlaying(false);
    isPlayingRef.current = false;
    setIsBuffering(false);
    setCurrentTime(0);
    currentTimeRef.current = 0;
    setDuration(0);
    setErrorMsg(null);
    setResumeOffer(null);
    getActiveCallbacks().onActiveChange?.(false);
    setTrack(null);
    trackRef.current = null;
    if (typeof window !== "undefined" && "mediaSession" in navigator) {
      navigator.mediaSession.playbackState = "none";
    }
  }, [persistCurrentPosition, clearRetryTimer, clearAnnounceState, getActiveCallbacks]);

  const recoverStream = useCallback((forcePlay = false) => {
    const audio = audioRef.current;
    const t = trackRef.current;
    if (!audio || !t || !t.cleanSrc) return;
    clearRetryTimer();
    const pos = currentTimeRef.current;
    setIsBuffering(true);
    setErrorMsg(null);
    podcastLog("stream:recover", { lessonId: t.lessonId, pos: Math.round(pos), attempt: retryCountRef.current });
    try {
      audio.src = t.cleanSrc;
      audio.playbackRate = rate;
      audio.load();
      if (pos > 0) {
        pendingResumeSeekRef.current = pos;
      }
      const shouldPlay = forcePlay || isPlayingRef.current || pendingAutoPlayRef.current;
      if (shouldPlay) {
        pendingAutoPlayRef.current = true;
        audio
          .play()
          .then(() => {
            setIsPlaying(true);
            isPlayingRef.current = true;
            setIsBuffering(false);
            setErrorMsg(null);
            retryCountRef.current = 0;
            pendingAutoPlayRef.current = false;
          })
          .catch((err) => {
            const errName = (err as Error)?.name || "UnknownError";
            if (errName === "AbortError") {
              // Wait for canplay to finish starting
              return;
            }
            setIsBuffering(false);
            if (errName === "NotAllowedError") {
              pendingAutoPlayRef.current = false;
              setErrorMsg(null);
              toast.info("Next lecture ready — tap Play to continue.", { duration: 3000 });
            }
          });
      } else {
        setIsBuffering(false);
      }
    } catch {
      setIsBuffering(false);
      setErrorMsg("Audio stream interrupted. Tap to retry.");
    }
  }, [clearRetryTimer, rate]);

  const scheduleAutoRetry = useCallback((forcePlay = false) => {
    const t = trackRef.current;
    if (!t || !t.cleanSrc) return;
    if (retryCountRef.current >= MAX_STREAM_RETRIES) {
      setIsBuffering(false);
      setIsPlaying(false);
      isPlayingRef.current = false;
      pendingAutoPlayRef.current = false;
      setErrorMsg("Audio stream interrupted. Tap to retry.");
      podcastLog("stream:retries-exhausted", { lessonId: t.lessonId, retries: retryCountRef.current });
      return;
    }
    const attempt = retryCountRef.current + 1;
    retryCountRef.current = attempt;
    const delayMs = attempt === 1 ? 1000 : attempt === 2 ? 2000 : 4000;
    setIsBuffering(true);
    setErrorMsg(null);
    podcastLog("stream:auto-retry", { lessonId: t.lessonId, attempt, delayMs });
    clearRetryTimer();
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      recoverStream(forcePlay);
    }, delayMs);
  }, [clearRetryTimer, recoverStream]);

  const loadTrack = useCallback(
    (
      nextTrack: ActiveAudioTrack,
      opts?: { autoPlay?: boolean; continuation?: boolean },
    ) => {
      const current = trackRef.current;
      const audio = audioRef.current;

      // Same track already loaded — just update metadata without interrupting playback!
      if (current && current.lessonId === nextTrack.lessonId && current.cleanSrc === nextTrack.cleanSrc) {
        setTrack(nextTrack);
        trackRef.current = nextTrack;
        if (opts?.autoPlay && !isPlayingRef.current) {
          void play();
        }
        return;
      }

      // Switching to a different lesson: persist old position first & cancel any stale announcement
      if (current) {
        persistCurrentPosition(true);
      }
      clearAnnounceState();

      hasTriggeredPreloadRef.current = false;
      endedHandledForSrcRef.current = null;
      lastSavedSecRef.current = -1;
      clearRetryTimer();
      retryCountRef.current = 0;
      setErrorMsg(null);
      setCurrentTime(0);
      currentTimeRef.current = 0;
      setDuration(0);

      const savedPos = getSavedAudioPosition(nextTrack.lessonId, userIdRef.current);
      const expectedAutoAdvance = Date.now() < expectAutoAdvanceUntilRef.current;
      const shouldAutoPlay = Boolean(opts?.autoPlay || opts?.continuation || expectedAutoAdvance);
      if (expectedAutoAdvance) {
        expectAutoAdvanceUntilRef.current = 0;
      }

      if (savedPos > 10 && !opts?.continuation && !expectedAutoAdvance) {
        setResumeOffer({ lessonId: nextTrack.lessonId, position: savedPos });
        pendingResumeSeekRef.current = null;
      } else {
        setResumeOffer(null);
        pendingResumeSeekRef.current = null;
      }

      setTrack(nextTrack);
      trackRef.current = nextTrack;
      pendingAutoPlayRef.current = shouldAutoPlay;

      if (audio) {
        audio.pause();
        audio.src = nextTrack.cleanSrc;
        audio.playbackRate = rate;
        audio.load();
        if (shouldAutoPlay) {
          setIsBuffering(true);
          podcastLog("global:autoplay:start", { lessonId: nextTrack.lessonId });
          audio
            .play()
            .then(() => {
              setIsPlaying(true);
              isPlayingRef.current = true;
              setIsBuffering(false);
              setErrorMsg(null);
              retryCountRef.current = 0;
              pendingAutoPlayRef.current = false;
              getActiveCallbacks().onActiveChange?.(true);
            })
            .catch((err) => {
              const errName = (err as Error)?.name || "UnknownError";
              podcastLog("global:autoplay:rejected", { lessonId: nextTrack.lessonId, errName });
              // AbortError / NotSupportedError before metadata is ready: wait for canplay to auto-start
              if (errName === "AbortError" || errName === "NotSupportedError") return;
              setIsPlaying(false);
              isPlayingRef.current = false;
              setIsBuffering(false);
              pendingAutoPlayRef.current = false;
              if (errName === "NotAllowedError") {
                // Browser blocked autoplay outside gesture: keep track ready with NO error banner
                setErrorMsg(null);
                toast.info("Next lecture ready — tap Play to continue.", { duration: 3500 });
              } else {
                // Transient network/decode error: silently auto-retry before surfacing an error
                scheduleAutoRetry(true);
              }
            });
        } else {
          setIsPlaying(false);
          isPlayingRef.current = false;
        }
      }
    },
    [persistCurrentPosition, clearRetryTimer, clearAnnounceState, scheduleAutoRetry, play, rate, getActiveCallbacks],
  );

  const acceptResume = useCallback(async () => {
    const offer = resumeOffer;
    const t = trackRef.current;
    if (!offer || !t || offer.lessonId !== t.lessonId) return;
    setResumeOffer(null);
    seek(offer.position);
    await play();
  }, [resumeOffer, seek, play]);

  const dismissResume = useCallback(() => {
    const t = trackRef.current;
    setResumeOffer(null);
    if (t) {
      clearAudioPosition(t.lessonId, userIdRef.current);
    }
    seek(0);
  }, [seek]);

  const triggerNext = useCallback(() => {
    const cbs = getActiveCallbacks();
    const t = trackRef.current;
    if (!cbs.onNextTrack) return;
    haptics.light();
    persistCurrentPosition(true);
    clearRetryTimer();
    soundFx.cancelAnnouncement("triggerNext");
    expectAutoAdvanceUntilRef.current = Date.now() + 25_000;
    if (isPodcastModeRef.current && announceNextRef.current && t?.nextTrackTitle) {
      playAnnouncementThen(() => {
        expectAutoAdvanceUntilRef.current = Date.now() + 25_000;
        cbs.onNextTrack?.();
      }, false);
    } else {
      cbs.onNextTrack();
    }
  }, [getActiveCallbacks, persistCurrentPosition, clearRetryTimer, playAnnouncementThen]);

  const triggerPrev = useCallback(() => {
    const cbs = getActiveCallbacks();
    if (!cbs.onPrevTrack) return;
    haptics.light();
    persistCurrentPosition(true);
    soundFx.cancelAnnouncement("triggerPrev");
    cbs.onPrevTrack();
  }, [getActiveCallbacks, persistCurrentPosition]);

  // MediaSession Metadata
  useEffect(() => {
    if (typeof window === "undefined" || !("mediaSession" in navigator) || !track) return;
    try {
      const origin = window.location.origin;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title || "Audio Lecture",
        artist: "Ritesh Sir — Easy Padhai",
        album: track.chapterTitle || track.subjectName || "Easy Padhai",
        artwork: [
          { src: `${origin}/easy-padhai-mark.png`, sizes: "96x96", type: "image/png" },
          { src: `${origin}/apple-touch-icon.png`, sizes: "180x180", type: "image/png" },
          { src: `${origin}/favicon.png`, sizes: "192x192", type: "image/png" },
          { src: `${origin}/easy-padhai-mark.png`, sizes: "512x512", type: "image/png" },
        ],
      });
    } catch {}
  }, [track]);

  // MediaSession Action Handlers
  useEffect(() => {
    if (typeof window === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const safe = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {}
    };
    safe("play", () => {
      void play();
      ms.playbackState = "playing";
    });
    safe("pause", () => {
      pause();
      ms.playbackState = "paused";
    });
    safe("stop", () => {
      close();
    });
    safe("seekbackward", (details) => skip(-(details?.seekOffset || 15)));
    safe("seekforward", (details) => skip(details?.seekOffset || 15));
    safe("seekto", (details) => {
      if (details.seekTime != null) seek(details.seekTime);
    });
    safe("previoustrack", () => triggerPrev());
    safe("nexttrack", () => triggerNext());
  }, [play, pause, close, skip, seek, triggerPrev, triggerNext]);

  const handleLoadedMetadata = () => {
    if (isAnnouncingRef.current) return;
    const audio = audioRef.current;
    const t = trackRef.current;
    if (!audio || !t) return;
    audio.playbackRate = rate;
    const dur = audio.duration || 0;
    setDuration(dur);
    setIsBuffering(false);
    setErrorMsg(null);

    if (pendingResumeSeekRef.current !== null && pendingResumeSeekRef.current > 0) {
      const target = Math.min(pendingResumeSeekRef.current, Math.max(0, dur - 3));
      pendingResumeSeekRef.current = null;
      audio.currentTime = target;
      setCurrentTime(target);
      currentTimeRef.current = target;
    }

    // Drop resume offer if saved position is basically at the end of the lecture
    setResumeOffer((prev) => {
      if (!prev || prev.lessonId !== t.lessonId) return prev;
      if (dur > 0 && prev.position >= dur - 10) return null;
      return prev;
    });
    updateMediaSessionPosition();
  };

  const handleTimeUpdate = () => {
    if (isAnnouncingRef.current) return;
    const audio = audioRef.current;
    const t = trackRef.current;
    if (!audio || !t) return;
    const time = audio.currentTime;
    setCurrentTime(time);
    currentTimeRef.current = time;
    const dur = audio.duration || duration;
    if (dur > 0 && time / dur >= 0.7) {
      getActiveCallbacks().onVerified?.();
    }
    if (
      isPodcastModeRef.current &&
      !hasTriggeredPreloadRef.current &&
      dur > 0 &&
      dur - time <= 90
    ) {
      hasTriggeredPreloadRef.current = true;
      getActiveCallbacks().onPreloadNext?.();
    }
    persistCurrentPosition(false);
  };

  const handleEnded = () => {
    if (isAnnouncingRef.current) {
      finishAnnouncement("ended");
      return;
    }
    const audio = audioRef.current;
    const t = trackRef.current;
    if (!t) return;
    if (endedHandledForSrcRef.current === t.cleanSrc) return;
    // Use live audio.duration (never stale React state) and a tolerant threshold so VBR MP3s
    // that end 5–8s early advance normally instead of stalling in a reconnect loop.
    const liveDur = audio?.duration;
    if (
      audio &&
      Number.isFinite(liveDur) &&
      (liveDur as number) > 30 &&
      audio.currentTime < (liveDur as number) - 10 &&
      audio.currentTime > 1 &&
      retryCountRef.current < MAX_STREAM_RETRIES
    ) {
      podcastLog("global:ended:premature", { cur: Math.round(audio.currentTime), dur: Math.round(liveDur as number) });
      scheduleAutoRetry(true);
      return;
    }

    endedHandledForSrcRef.current = t.cleanSrc;
    clearRetryTimer();
    podcastLog("global:ended:fired", { lessonId: t.lessonId, isPodcastMode: isPodcastModeRef.current });

    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    soundFx.cancelAnnouncement("handleEnded");
    setIsPlaying(false);
    isPlayingRef.current = false;
    setResumeOffer(null);
    clearAudioPosition(t.lessonId, userIdRef.current);
    const cbs = getActiveCallbacks();
    cbs.onActiveChange?.(false);
    cbs.onVerified?.();

    if (sleepTimer === "end") {
      setSleepTimer("off");
      setSleepSecondsLeft(null);
      haptics.medium();
      toast.info("Sleep Timer reached end of lecture — pausing playback.");
      return;
    }

    if (cbs.onNextTrack) {
      if (isPodcastModeRef.current) {
        haptics.light();
        expectAutoAdvanceUntilRef.current = Date.now() + 25_000;
        const nextTitle = t.nextTrackTitle || "next lecture";
        if (announceNextRef.current) {
          toast.info(`Up Next: "${nextTitle}"`, { duration: 2500 });
          playAnnouncementThen(() => {
            expectAutoAdvanceUntilRef.current = Date.now() + 25_000;
            cbs.onNextTrack?.();
          }, false);
        } else {
          cbs.onNextTrack();
        }
      } else {
        toast.info("Lesson ended. Tap Next to play the next lecture.", { duration: 3500 });
      }
    }
  };

  const value = useMemo<AudioContextValue>(
    () => ({
      track,
      isPlaying,
      isBuffering,
      currentTime,
      duration,
      rate,
      errorMsg,
      resumeOffer,
      isPodcastMode,
      announceNext,
      sleepTimer,
      sleepSecondsLeft,
      loadTrack,
      play,
      pause,
      togglePlay,
      seek,
      skip,
      setRate,
      acceptResume,
      dismissResume,
      setPodcastMode,
      setAnnounceNext,
      cycleSleepTimer,
      recoverStream,
      close,
      registerCallbacks,
      triggerNext,
      triggerPrev,
    }),
    [
      track,
      isPlaying,
      isBuffering,
      currentTime,
      duration,
      rate,
      errorMsg,
      resumeOffer,
      isPodcastMode,
      announceNext,
      sleepTimer,
      sleepSecondsLeft,
      loadTrack,
      play,
      pause,
      togglePlay,
      seek,
      skip,
      setRate,
      acceptResume,
      dismissResume,
      setPodcastMode,
      setAnnounceNext,
      cycleSleepTimer,
      recoverStream,
      close,
      registerCallbacks,
      triggerNext,
      triggerPrev,
    ],
  );

  return (
    <AudioPlayerContext.Provider value={value}>
      {/* Single global <audio> element so playback survives SPA navigation seamlessly */}
      <audio
        ref={audioRef}
        preload="none"
        playsInline
        className="hidden"
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onEnded={handleEnded}
        onError={() => {
          if (isAnnouncingRef.current) {
            finishAnnouncement("error");
            return;
          }
          const audio = audioRef.current;
          const t = trackRef.current;
          // Ignore spurious errors emitted when src is intentionally cleared (close/reset)
          if (!t || !audio || !audio.getAttribute("src")) return;
          scheduleAutoRetry(isPlayingRef.current || pendingAutoPlayRef.current);
        }}
        onWaiting={() => {
          if (!isAnnouncingRef.current) setIsBuffering(true);
        }}
        onCanPlay={() => {
          if (isAnnouncingRef.current) {
            audioRef.current?.play().catch(() => {});
            return;
          }
          setIsBuffering(false);
          if (pendingAutoPlayRef.current && audioRef.current && !isPlayingRef.current) {
            pendingAutoPlayRef.current = false;
            audioRef.current
              .play()
              .then(() => {
                setIsPlaying(true);
                isPlayingRef.current = true;
                retryCountRef.current = 0;
                setErrorMsg(null);
                getActiveCallbacks().onActiveChange?.(true);
              })
              .catch((err) => {
                const errName = (err as Error)?.name || "UnknownError";
                if (errName === "NotAllowedError") {
                  setErrorMsg(null);
                  toast.info("Next lecture ready — tap Play to continue.", { duration: 3000 });
                } else if (errName !== "AbortError") {
                  scheduleAutoRetry(true);
                }
              });
          }
        }}
        onPlaying={() => {
          if (isAnnouncingRef.current) return;
          clearRetryTimer();
          retryCountRef.current = 0;
          setIsBuffering(false);
          setIsPlaying(true);
          isPlayingRef.current = true;
          setErrorMsg(null);
          if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
        }}
        onPlay={() => {
          if (isAnnouncingRef.current) return;
          const t = trackRef.current;
          if (audioRef.current) audioRef.current.playbackRate = rate;
          setIsPlaying(true);
          isPlayingRef.current = true;
          getActiveCallbacks().onActiveChange?.(true);
          // Deduplicate first_lesson_play per lesson so mini-player play/pause never double-counts!
          if (t && !playedAnalyticsRef.current.has(t.lessonId)) {
            playedAnalyticsRef.current.add(t.lessonId);
            trackEvent("first_lesson_play", {
              class_level: t.classLevel,
              subject: t.subjectName,
              chapter_slug: t.chapterSlug,
              lesson_kind: "audio",
            });
          }
          if (t && t.chapterSlug && t.chapterId) {
            saveLastStudy({
              userId: userIdRef.current,
              slug: t.chapterSlug,
              chapterId: t.chapterId,
              chapterTitle: t.chapterTitle || "",
              subjectId: t.subjectId,
              subjectName: t.subjectName,
              classLevel: t.classLevel,
              lessonId: t.lessonId,
              lessonTitle: t.title,
              positionSeconds: Math.floor(currentTimeRef.current || 0),
              updatedAt: Date.now(),
            });
          }
          if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
          updateMediaSessionPosition();
        }}
        onPause={() => {
          if (isAnnouncingRef.current) return;
          persistCurrentPosition(true);
          setIsPlaying(false);
          isPlayingRef.current = false;
          getActiveCallbacks().onActiveChange?.(false);
          if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
          updateMediaSessionPosition();
        }}
      />
      {children}
    </AudioPlayerContext.Provider>
  );
}

export function useAudioPlayer() {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) {
    throw new Error("useAudioPlayer must be used within an AudioProvider");
  }
  return ctx;
}

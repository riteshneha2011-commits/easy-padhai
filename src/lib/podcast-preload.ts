/**
 * Lightweight Podcast Mode preloader + live on-screen debug ring buffer.
 *
 * Uses an abortable HTTP Range fetch (first 256 KB) instead of a second <audio>
 * element so it NEVER steals mobile audio focus or MediaSession from the active player.
 */

export const APP_BUILD_ID = "2027.01.02-podcast3";

type PreloadEntry = {
  lessonId: string;
  url: string;
  controller: AbortController | null;
};

let currentPreload: PreloadEntry | null = null;

export type PodcastDebugEvent = {
  ts: string;
  step: string;
  detail: string;
};

const MAX_DEBUG_EVENTS = 15;
const debugEvents: PodcastDebugEvent[] = [];
const debugListeners = new Set<(events: PodcastDebugEvent[]) => void>();

export function getPodcastDebugEvents(): PodcastDebugEvent[] {
  return [...debugEvents];
}

export function subscribePodcastDebug(cb: (events: PodcastDebugEvent[]) => void): () => void {
  debugListeners.add(cb);
  cb([...debugEvents]);
  return () => {
    debugListeners.delete(cb);
  };
}

export function clearPodcastDebugEvents() {
  debugEvents.length = 0;
  for (const cb of debugListeners) cb([]);
}

export function isPodcastDebugEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem("ep_podcast_debug") === "1" ||
      new URLSearchParams(window.location.search).get("podcast_debug") === "1"
    );
  } catch {
    return false;
  }
}

export function podcastLog(step: string, details?: Record<string, unknown>) {
  if (!isPodcastDebugEnabled()) return;
  const ts = new Date().toISOString().slice(11, 23);
  const detail = details
    ? Object.entries(details)
        .map(([k, v]) => `${k}=${String(v)}`)
        .join(" ")
    : "";
  debugEvents.push({ ts, step, detail });
  if (debugEvents.length > MAX_DEBUG_EVENTS) {
    debugEvents.splice(0, debugEvents.length - MAX_DEBUG_EVENTS);
  }
  for (const cb of debugListeners) {
    cb([...debugEvents]);
  }
  if (details) {
    console.log(`[PodcastDebug ${ts}] ${step}`, details);
  } else {
    console.log(`[PodcastDebug ${ts}] ${step}`);
  }
}

function isSlowOrSaveData(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === "slow-2g" || conn.effectiveType === "2g";
}

export function cancelPodcastPreload(keepLessonId?: string) {
  if (!currentPreload) return;
  if (keepLessonId && currentPreload.lessonId === keepLessonId) return;
  if (currentPreload.controller) {
    try {
      currentPreload.controller.abort();
    } catch {
      // ignore abort errors
    }
  }
  currentPreload = null;
}

export function getPreloadedAudioUrl(lessonId: string): string | null {
  if (!currentPreload || currentPreload.lessonId !== lessonId) return null;
  return currentPreload.url;
}

export function warmNextLessonAudio(lessonId: string, resolvedUrl: string) {
  if (typeof window === "undefined" || !lessonId || !resolvedUrl) return;
  if (currentPreload?.lessonId === lessonId && currentPreload.url === resolvedUrl) {
    return;
  }

  cancelPodcastPreload();

  // Respect Data Saver / 2G: cache resolved URL only, skip Range prefetch
  if (isSlowOrSaveData()) {
    podcastLog("preload:url-only-datasaver", { lessonId });
    currentPreload = { lessonId, url: resolvedUrl, controller: null };
    return;
  }

  const controller = new AbortController();
  currentPreload = { lessonId, url: resolvedUrl, controller };
  podcastLog("preload:range-start", { lessonId });

  const cleanUrl = resolvedUrl.split("?")[0];
  void fetch(cleanUrl, {
    method: "GET",
    headers: { Range: "bytes=0-262143" },
    signal: controller.signal,
    mode: "cors",
    credentials: "omit",
  })
    .then((res) => {
      podcastLog("preload:range-done", { lessonId, status: res.status });
    })
    .catch((err) => {
      if ((err as Error)?.name !== "AbortError") {
        podcastLog("preload:range-error", { lessonId, error: (err as Error)?.name });
      }
    });
}

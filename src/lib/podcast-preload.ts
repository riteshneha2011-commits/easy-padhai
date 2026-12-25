/**
 * Lightweight Podcast Mode preloader for seamless next-lecture transitions.
 *
 * Preloads ONLY the single next lecture (not the whole chapter):
 * 1. Resolves the stream URL into memory / React Query cache so "Fetching stream link" is already done.
 * 2. Warms up a single hidden <audio preload="auto"> element (skipped on Data Saver / 2G connections).
 * 3. Cancels/replaces cleanly whenever the user jumps tracks so stale preloads never linger.
 */

type PreloadEntry = {
  lessonId: string;
  url: string;
  audioEl: HTMLAudioElement | null;
};

let currentPreload: PreloadEntry | null = null;
let preloadSeq = 0;

function isSlowOrSaveData(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === "slow-2g" || conn.effectiveType === "2g";
}

export function cancelPodcastPreload(keepLessonId?: string) {
  preloadSeq += 1;
  if (!currentPreload) return;
  if (keepLessonId && currentPreload.lessonId === keepLessonId) return;
  if (currentPreload.audioEl) {
    try {
      currentPreload.audioEl.pause();
      currentPreload.audioEl.removeAttribute("src");
      currentPreload.audioEl.load();
    } catch {
      // ignore cleanup errors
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
  const seq = preloadSeq;

  // Respect Data Saver / 2G: keep resolved URL cached, skip aggressive buffering
  if (isSlowOrSaveData()) {
    currentPreload = { lessonId, url: resolvedUrl, audioEl: null };
    return;
  }

  try {
    const audio = new Audio();
    audio.preload = "auto";
    audio.muted = true;
    audio.crossOrigin = "anonymous";
    audio.src = resolvedUrl.split("?")[0];
    audio.load();

    if (seq !== preloadSeq) {
      audio.removeAttribute("src");
      audio.load();
      return;
    }

    currentPreload = { lessonId, url: resolvedUrl, audioEl: audio };
  } catch {
    currentPreload = { lessonId, url: resolvedUrl, audioEl: null };
  }
}

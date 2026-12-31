export type LastStudyRecord = {
  userId?: string | null;
  slug: string;
  chapterId: string;
  chapterTitle: string;
  subjectId?: string;
  subjectName?: string;
  classLevel?: number;
  lessonId: string;
  lessonTitle?: string;
  positionSeconds?: number;
  updatedAt: number;
};

export const LAST_STUDY_STORAGE_KEY = "easypadhai_last_study";
export const LAST_STUDY_EVENT = "easypadhai-last-study-updated";
const MAX_AGE_MS = 30 * 86400 * 1000;

function scopedKey(userId?: string | null): string {
  return userId ? `${LAST_STUDY_STORAGE_KEY}_${userId}` : LAST_STUDY_STORAGE_KEY;
}

export function getLastStudy(userId?: string | null): LastStudyRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw =
      (userId ? localStorage.getItem(scopedKey(userId)) : null) ??
      localStorage.getItem(LAST_STUDY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastStudyRecord>;
    if (!parsed?.slug || !parsed?.lessonId) return null;
    // Public curriculum only (never expose private classes like Class 5)
    if (
      typeof parsed.classLevel === "number" &&
      (parsed.classLevel < 9 || parsed.classLevel > 12)
    ) {
      return null;
    }
    if (parsed.updatedAt && Date.now() - parsed.updatedAt > MAX_AGE_MS) {
      return null;
    }
    // Prevent leaking another logged-in user's history on a shared device
    if (userId && parsed.userId && parsed.userId !== userId) {
      return null;
    }
    return parsed as LastStudyRecord;
  } catch {
    return null;
  }
}

export function saveLastStudy(record: LastStudyRecord): void {
  if (typeof window === "undefined") return;
  if (
    typeof record.classLevel === "number" &&
    (record.classLevel < 9 || record.classLevel > 12)
  ) {
    return;
  }
  try {
    const payload: LastStudyRecord = {
      ...record,
      updatedAt: record.updatedAt || Date.now(),
    };
    const serialized = JSON.stringify(payload);
    localStorage.setItem(LAST_STUDY_STORAGE_KEY, serialized);
    if (record.userId) {
      localStorage.setItem(scopedKey(record.userId), serialized);
    }
    window.dispatchEvent(new Event(LAST_STUDY_EVENT));
  } catch {
    // storage disabled or full
  }
}

export function getSavedAudioPosition(
  lessonId: string,
  userId?: string | null,
  fallbackKey?: string,
): number {
  if (typeof window === "undefined") return 0;
  try {
    const candidates = [
      userId ? `easypadhai_audio_pos_${userId}_${lessonId}` : null,
      `easypadhai_audio_pos_${lessonId}`,
      fallbackKey ?? null,
    ].filter(Boolean) as string[];
    for (const k of candidates) {
      const val = localStorage.getItem(k);
      if (val) {
        const n = parseFloat(val);
        if (Number.isFinite(n) && n > 0) return n;
      }
    }
  } catch {
    // ignore
  }
  return 0;
}

export function saveAudioPosition(
  lessonId: string,
  seconds: number,
  userId?: string | null,
  fallbackKey?: string,
): void {
  if (typeof window === "undefined") return;
  try {
    const v = Math.max(0, seconds).toFixed(1);
    localStorage.setItem(`easypadhai_audio_pos_${lessonId}`, v);
    if (userId) {
      localStorage.setItem(`easypadhai_audio_pos_${userId}_${lessonId}`, v);
    }
    if (fallbackKey) {
      localStorage.setItem(fallbackKey, v);
    }
  } catch {
    // ignore
  }
}

export function clearAudioPosition(
  lessonId: string,
  userId?: string | null,
  fallbackKey?: string,
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(`easypadhai_audio_pos_${lessonId}`);
    if (userId) {
      localStorage.removeItem(`easypadhai_audio_pos_${userId}_${lessonId}`);
    }
    if (fallbackKey) {
      localStorage.removeItem(fallbackKey);
    }
  } catch {
    // ignore
  }
}

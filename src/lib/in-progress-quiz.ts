export type InProgressQuizAttempt = {
  testId: string;
  testTitle: string;
  chapterSlug?: string | null;
  chapterTitle?: string | null;
  lessonId?: string | null;
  answeredCount: number;
  totalQuestions: number;
  answers: Record<string, number>;
  updatedAt: number;
};

const STORAGE_KEY_PREFIX = "easypadhai_in_progress_quizzes";
export const IN_PROGRESS_QUIZ_EVENT = "easypadhai-in-progress-quizzes-updated";
const MAX_AGE_MS = 14 * 86400 * 1000;

function keyFor(userId?: string | null): string {
  return userId ? `${STORAGE_KEY_PREFIX}_${userId}` : STORAGE_KEY_PREFIX;
}

export function getInProgressQuizzes(userId?: string | null): InProgressQuizAttempt[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as InProgressQuizAttempt[];
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed
      .filter((a) => a && a.testId && a.answeredCount > 0 && now - (a.updatedAt || 0) < MAX_AGE_MS)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    return [];
  }
}

export function getInProgressQuiz(
  testId: string,
  userId?: string | null,
): InProgressQuizAttempt | null {
  return getInProgressQuizzes(userId).find((a) => a.testId === testId) ?? null;
}

export function saveInProgressQuiz(
  attempt: InProgressQuizAttempt,
  userId?: string | null,
): void {
  if (typeof window === "undefined") return;
  try {
    const current = getInProgressQuizzes(userId).filter((a) => a.testId !== attempt.testId);
    const next = [attempt, ...current].slice(0, 15);
    localStorage.setItem(keyFor(userId), JSON.stringify(next));
    window.dispatchEvent(new Event(IN_PROGRESS_QUIZ_EVENT));
  } catch {
    // ignore
  }
}

export function clearInProgressQuiz(testId: string, userId?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const next = getInProgressQuizzes(userId).filter((a) => a.testId !== testId);
    localStorage.setItem(keyFor(userId), JSON.stringify(next));
    window.dispatchEvent(new Event(IN_PROGRESS_QUIZ_EVENT));
  } catch {
    // ignore
  }
}

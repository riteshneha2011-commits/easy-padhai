/**
 * Central, single-source-of-truth catalogue statistics & admin data-health checker.
 *
 * LOCKED PUBLIC DEFINITIONS (Class 9–12, excluding private/family classes):
 * 1. liveChapters:
 *    Published chapters in published, public Class 9–12 subjects that contain
 *    at least 1 published lesson. Empty / Coming Soon chapters are excluded.
 * 2. audioLectures:
 *    Published lessons inside live public Class 9–12 chapters that have an
 *    actual non-empty `audio_url` attached and are NOT `kind === "summary"`.
 * 3. publishedQuizzes:
 *    Published, non-challenge quizzes/tests attached to published, public
 *    Class 9–12 chapters that have at least 1 question.
 */

import { createPublicClient } from "./db.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getPrivateClasses } from "./visibility.server";

export type PublicClassBreakdown = {
  classLevel: number;
  liveChapters: number;
  audioLectures: number;
  publishedQuizzes: number;
  emptyChapters: number;
};

export type PublicCatalogStats = {
  scope: "class-9-12";
  liveChapters: number;
  audioLectures: number;
  publishedQuizzes: number;
  totalPublishedLessons: number;
  summaryLessons: number;
  emptyPublishedChapters: number;
  byClass: PublicClassBreakdown[];
  generatedAt: string;
  degraded: boolean;
};

const STATS_CACHE_TTL_MS = 60_000;
let statsCache: { data: PublicCatalogStats; expiresAt: number } | null = null;
let lastKnownGoodStats: PublicCatalogStats | null = null;
let statsInflight: Promise<PublicCatalogStats | null> | null = null;
let catalogMutationEpoch = 0;

export function invalidateCatalogStatsCache() {
  catalogMutationEpoch += 1;
  statsCache = null;
}

export function getCatalogMutationEpoch() {
  return catalogMutationEpoch;
}

function hasQuestions(questions?: Array<{ id?: string; count?: number }>): boolean {
  if (!Array.isArray(questions) || questions.length === 0) return false;
  const first = questions[0];
  if (first && typeof first.count === "number") return first.count > 0;
  return true;
}

function isRealTest(t: {
  title?: string | null;
  description?: string | null;
  questions?: Array<{ id?: string; count?: number }>;
}) {
  if (t.title?.includes("[CHALLENGE:")) return false;
  if (t.description?.includes('"challenge"')) return false;
  return hasQuestions(t.questions);
}

async function fetchAllPublicRows<T>(
  buildQuery: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await buildQuery(from, from + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    out.push(...data);
    if (data.length < pageSize) break;
  }
  return out;
}

export async function fetchPublicCatalogStats(): Promise<PublicCatalogStats | null> {
  const now = Date.now();
  if (statsCache && statsCache.expiresAt > now) {
    return statsCache.data;
  }
  if (statsInflight) {
    return statsInflight;
  }

  statsInflight = loadPublicCatalogStats().finally(() => {
    statsInflight = null;
  });
  return statsInflight;
}

async function loadPublicCatalogStats(): Promise<PublicCatalogStats | null> {
  const now = Date.now();
  try {
    const [supabase, privateClasses] = await Promise.all([
      Promise.resolve(createPublicClient()),
      getPrivateClasses(),
    ]);

    const [subjects, chapters, lessons, tests] = await Promise.all([
      fetchAllPublicRows<{ id: string; class_level: number; published: boolean }>((from, to) =>
        supabase
          .from("subjects")
          .select("id, class_level, published")
          .eq("published", true)
          .order("id")
          .range(from, to),
      ),
      fetchAllPublicRows<{ id: string; subject_id: string; published: boolean }>((from, to) =>
        supabase
          .from("chapters")
          .select("id, subject_id, published")
          .eq("published", true)
          .order("id")
          .range(from, to),
      ),
      fetchAllPublicRows<{
        id: string;
        chapter_id: string;
        kind: string | null;
        audio_url: string | null;
        published: boolean;
      }>((from, to) =>
        supabase
          .from("lessons")
          .select("id, chapter_id, kind, audio_url, published")
          .eq("published", true)
          .order("id")
          .range(from, to),
      ),
      fetchAllPublicRows<{
        id: string;
        chapter_id: string;
        title?: string | null;
        description?: string | null;
        questions?: Array<{ count: number }>;
      }>((from, to) =>
        supabase
          .from("tests")
          .select("id, chapter_id, title, description, published, questions(count)")
          .eq("published", true)
          .order("id")
          .range(from, to),
      ),
    ]);

    const publicSubjects = (subjects ?? []).filter(
      (s) => s.class_level >= 9 && s.class_level <= 12 && !privateClasses.has(s.class_level),
    );
    const subjectClassMap = new Map<string, number>();
    for (const s of publicSubjects) {
      subjectClassMap.set(s.id, s.class_level);
    }

    const publicChapters = (chapters ?? []).filter((c) => subjectClassMap.has(c.subject_id));
    const chapterClassMap = new Map<string, number>();
    for (const c of publicChapters) {
      const lvl = subjectClassMap.get(c.subject_id);
      if (lvl !== undefined) chapterClassMap.set(c.id, lvl);
    }

    const publicLessons = (lessons ?? []).filter((l) => chapterClassMap.has(l.chapter_id));
    const liveChapterIds = new Set(publicLessons.map((l) => l.chapter_id));

    const audioLectures = publicLessons.filter(
      (l) => Boolean(l.audio_url && String(l.audio_url).trim().length > 0) && l.kind !== "summary",
    );
    const summaryLessons = publicLessons.filter((l) => l.kind === "summary");

    const publicTests = (tests ?? []).filter(
      (t) => chapterClassMap.has(t.chapter_id) && isRealTest(t),
    );

    const byClassMap = new Map<number, PublicClassBreakdown>();
    for (const cls of new Set(publicSubjects.map((s) => s.class_level))) {
      byClassMap.set(cls, {
        classLevel: cls,
        liveChapters: 0,
        audioLectures: 0,
        publishedQuizzes: 0,
        emptyChapters: 0,
      });
    }

    for (const c of publicChapters) {
      const cls = chapterClassMap.get(c.id)!;
      const entry = byClassMap.get(cls);
      if (!entry) continue;
      if (liveChapterIds.has(c.id)) entry.liveChapters += 1;
      else entry.emptyChapters += 1;
    }
    for (const l of audioLectures) {
      const cls = chapterClassMap.get(l.chapter_id);
      if (cls !== undefined) byClassMap.get(cls)!.audioLectures += 1;
    }
    for (const t of publicTests) {
      const cls = chapterClassMap.get(t.chapter_id);
      if (cls !== undefined) byClassMap.get(cls)!.publishedQuizzes += 1;
    }

    const stats: PublicCatalogStats = {
      scope: "class-9-12",
      liveChapters: liveChapterIds.size,
      audioLectures: audioLectures.length,
      publishedQuizzes: publicTests.length,
      totalPublishedLessons: publicLessons.length,
      summaryLessons: summaryLessons.length,
      emptyPublishedChapters: publicChapters.length - liveChapterIds.size,
      byClass: Array.from(byClassMap.values()).sort((a, b) => a.classLevel - b.classLevel),
      generatedAt: new Date().toISOString(),
      degraded: false,
    };

    statsCache = { data: stats, expiresAt: now + STATS_CACHE_TTL_MS };
    lastKnownGoodStats = stats;
    return stats;
  } catch (err) {
    console.error("[catalog-stats.server] Query failed:", err);
    if (lastKnownGoodStats) {
      return { ...lastKnownGoodStats, degraded: true };
    }
    return null;
  }
}

export type DataHealthIssue = {
  severity: "warning" | "info";
  category:
    | "empty-chapter"
    | "missing-audio"
    | "missing-summary"
    | "missing-quiz"
    | "orphan-quiz"
    | "duplicate-order";
  message: string;
  targetId: string;
  classLevel?: number;
};

export type AdminDataHealthReport = {
  generatedAt: string;
  publicTotals: {
    classes: number[];
    liveChapters: number;
    audioLectures: number;
    publishedQuizzes: number;
    emptyPublishedChapters: number;
  };
  privateTotals: {
    classes: number[];
    subjects: number;
    chapters: number;
    lessons: number;
    quizzes: number;
  };
  issues: DataHealthIssue[];
  statsMismatch: string | null;
};

export async function computeAdminDataHealthReport(): Promise<AdminDataHealthReport> {
  const [privateClasses, publicStats, subjectsRes, chaptersRes, lessonsRes, testsRes] =
    await Promise.all([
      getPrivateClasses(),
      fetchPublicCatalogStats(),
      supabaseAdmin.from("subjects").select("id, name, class_level, published"),
      supabaseAdmin.from("chapters").select("id, subject_id, title, slug, order_index, published"),
      supabaseAdmin
        .from("lessons")
        .select("id, chapter_id, title, kind, audio_url, summary, order_index, published"),
      supabaseAdmin
        .from("tests")
        .select("id, chapter_id, title, description, published, questions(id)"),
    ]);

  const subjects = subjectsRes.data ?? [];
  const chapters = chaptersRes.data ?? [];
  const lessons = lessonsRes.data ?? [];
  const tests = (testsRes.data as Array<{
    id: string;
    chapter_id: string | null;
    title: string;
    description: string | null;
    published: boolean;
    questions?: Array<{ id: string }>;
  }>) ?? [];

  const subMap = new Map(subjects.map((s) => [s.id, s]));
  const chapMap = new Map(chapters.map((c) => [c.id, c]));
  const lessonMap = new Map(lessons.map((l) => [l.id, l]));

  const issues: DataHealthIssue[] = [];

  // 1. Published chapters with 0 published lessons
  for (const ch of chapters) {
    if (!ch.published) continue;
    const sub = subMap.get(ch.subject_id);
    if (!sub || !sub.published) continue;
    const pubLessons = lessons.filter((l) => l.chapter_id === ch.id && l.published);
    if (pubLessons.length === 0) {
      issues.push({
        severity: "warning",
        category: "empty-chapter",
        message: `Empty published chapter: "${ch.title}" (Class ${sub.class_level} ${sub.name})`,
        targetId: ch.id,
        classLevel: sub.class_level,
      });
    }

    // 4a. Duplicate lesson order within chapter
    const orderCounts = new Map<number, number>();
    for (const l of pubLessons) {
      const ord = l.order_index ?? 0;
      orderCounts.set(ord, (orderCounts.get(ord) ?? 0) + 1);
    }
    for (const [ord, count] of orderCounts) {
      if (count > 1) {
        issues.push({
          severity: "warning",
          category: "duplicate-order",
          message: `Duplicate lesson order #${ord} (${count} lessons) in "${ch.title}"`,
          targetId: ch.id,
          classLevel: sub.class_level,
        });
      }
    }
  }

  // 4b. Duplicate chapter order within subject
  for (const sub of subjects) {
    const pubChs = chapters.filter((c) => c.subject_id === sub.id && c.published);
    const ordMap = new Map<number, number>();
    for (const c of pubChs) {
      const ord = c.order_index ?? 0;
      ordMap.set(ord, (ordMap.get(ord) ?? 0) + 1);
    }
    for (const [ord, count] of ordMap) {
      if (count > 1) {
        issues.push({
          severity: "warning",
          category: "duplicate-order",
          message: `Duplicate chapter order #${ord} (${count} chapters) in Class ${sub.class_level} ${sub.name}`,
          targetId: sub.id,
          classLevel: sub.class_level,
        });
      }
    }
  }

  // 2. Published lessons missing audio / summary / quiz
  const lessonIdsWithQuiz = new Set<string>();
  for (const t of tests) {
    if (t.description?.startsWith("lesson:")) {
      const lid = t.description.slice(7).split("|")[0]?.trim();
      if (lid) lessonIdsWithQuiz.add(lid);
    }
  }

  for (const l of lessons) {
    if (!l.published) continue;
    const ch = chapMap.get(l.chapter_id);
    const sub = ch ? subMap.get(ch.subject_id) : undefined;
    if (!ch || !ch.published || !sub || !sub.published) continue;

    if (l.kind !== "summary" && (!l.audio_url || !String(l.audio_url).trim())) {
      issues.push({
        severity: "warning",
        category: "missing-audio",
        message: `Missing audio: "${l.title}" (Class ${sub.class_level})`,
        targetId: l.id,
        classLevel: sub.class_level,
      });
    }
    if (!l.summary || !String(l.summary).trim()) {
      issues.push({
        severity: "info",
        category: "missing-summary",
        message: `Missing summary: "${l.title}" (Class ${sub.class_level})`,
        targetId: l.id,
        classLevel: sub.class_level,
      });
    }
    if (l.kind !== "summary" && !lessonIdsWithQuiz.has(l.id)) {
      issues.push({
        severity: "info",
        category: "missing-quiz",
        message: `No lesson quiz linked: "${l.title}" (Class ${sub.class_level})`,
        targetId: l.id,
        classLevel: sub.class_level,
      });
    }
  }

  // 3. Orphan quizzes (not pointing to a valid chapter or tagged lesson missing)
  for (const t of tests) {
    if (t.title?.includes("[CHALLENGE:")) continue;
    if (!t.chapter_id || !chapMap.has(t.chapter_id)) {
      issues.push({
        severity: "warning",
        category: "orphan-quiz",
        message: `Orphan quiz (missing chapter): "${t.title}"`,
        targetId: t.id,
      });
      continue;
    }
    if (t.description?.startsWith("lesson:")) {
      const lid = t.description.slice(7).split("|")[0]?.trim();
      if (lid && !lessonMap.has(lid)) {
        issues.push({
          severity: "warning",
          category: "orphan-quiz",
          message: `Orphan quiz (lesson deleted): "${t.title}"`,
          targetId: t.id,
        });
      }
    }
  }

  // Private totals (separate from public!)
  const privSubs = subjects.filter((s) => privateClasses.has(s.class_level));
  const privSubIds = new Set(privSubs.map((s) => s.id));
  const privChaps = chapters.filter((c) => privSubIds.has(c.subject_id));
  const privChapIds = new Set(privChaps.map((c) => c.id));
  const privLessons = lessons.filter((l) => privChapIds.has(l.chapter_id));
  const privTests = tests.filter((t) => t.chapter_id && privChapIds.has(t.chapter_id));

  // Public totals verification
  const pubSubs = subjects.filter(
    (s) => s.class_level >= 9 && s.class_level <= 12 && s.published && !privateClasses.has(s.class_level),
  );
  const pubSubIds = new Set(pubSubs.map((s) => s.id));
  const pubChaps = chapters.filter((c) => pubSubIds.has(c.subject_id) && c.published);
  const pubChapIds = new Set(pubChaps.map((c) => c.id));
  const pubLessons = lessons.filter((l) => pubChapIds.has(l.chapter_id) && l.published);
  const adminLiveChapters = new Set(pubLessons.map((l) => l.chapter_id)).size;

  const statsMismatch =
    publicStats && publicStats.liveChapters !== adminLiveChapters
      ? `Cached public stats (${publicStats.liveChapters}) differ from DB live chapters (${adminLiveChapters}).`
      : null;

  return {
    generatedAt: new Date().toISOString(),
    publicTotals: {
      classes: Array.from(new Set(pubSubs.map((s) => s.class_level))).sort((a, b) => a - b),
      liveChapters: publicStats?.liveChapters ?? adminLiveChapters,
      audioLectures: publicStats?.audioLectures ?? 0,
      publishedQuizzes: publicStats?.publishedQuizzes ?? 0,
      emptyPublishedChapters: publicStats?.emptyPublishedChapters ?? 0,
    },
    privateTotals: {
      classes: Array.from(privateClasses).sort((a, b) => a - b),
      subjects: privSubs.length,
      chapters: privChaps.length,
      lessons: privLessons.length,
      quizzes: privTests.length,
    },
    issues,
    statsMismatch,
  };
}

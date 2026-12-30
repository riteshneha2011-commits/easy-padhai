import { createPublicClient } from "./db.server";
import { parseLessonSchedule, parseLessonDurationSeconds } from "./schedule";
import { getPrivateClasses } from "./visibility.server";
import { invalidateCatalogStatsCache } from "./catalog-stats.server";
import { cleanPlainDescription } from "./coming-soon-subjects";

function hasNonEmptyVideo(videoUrl: unknown): boolean {
  if (!videoUrl) return false;
  const raw = String(videoUrl).trim();
  if (!raw || raw === "[]" || raw === "null") return false;
  if (raw.startsWith("[")) {
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) && arr.some((item) => item && typeof item.url === "string" && item.url.trim().length > 0);
    } catch {
      return false;
    }
  }
  return raw.length > 0;
}

export type CatalogLesson = {
  id: string;
  chapter_id: string;
  title: string;
  order_index: number;
  kind: string | null;
  duration_minutes: number | null;
  hasAudio: boolean;
  hasVideo: boolean;
  hasPdf: boolean;
  hasSummary: boolean;
  hasQuiz: boolean;
  testId?: string | null;
  scheduled_at?: string | null;
  isScheduled?: boolean;
};

export type CatalogChapter = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  order_index: number;
  lessonCount: number;
  testId: string | null;
  lessons: CatalogLesson[];
};

export type CatalogSubject = {
  id: string;
  slug: string;
  name: string;
  class_level: number;
  description: string | null;
  order_index?: number;
  chapters: CatalogChapter[];
};

// Lightweight in-memory TTL cache to avoid repeated multi-table Supabase round-trips on cold loads
const CATALOG_CACHE_TTL_MS = 60_000;
let catalogCache: { data: CatalogSubject[]; expiresAt: number } | null = null;
let catalogInflight: Promise<CatalogSubject[]> | null = null;

export function invalidateCatalogCache() {
  catalogCache = null;
  invalidateCatalogStatsCache();
}

export async function fetchCatalog(): Promise<CatalogSubject[]> {
  const now = Date.now();
  if (catalogCache && catalogCache.expiresAt > now) {
    return catalogCache.data;
  }
  if (catalogInflight) {
    return catalogInflight;
  }

  catalogInflight = loadCatalogFromDb()
    .then((data) => {
      catalogCache = { data, expiresAt: Date.now() + CATALOG_CACHE_TTL_MS };
      return data;
    })
    .finally(() => {
      catalogInflight = null;
    });

  return catalogInflight;
}

async function loadCatalogFromDb(): Promise<CatalogSubject[]> {
  const [supabase, privateClasses] = await Promise.all([
    Promise.resolve(createPublicClient()),
    getPrivateClasses(),
  ]);

function hasTestQuestions(questions?: Array<{ id?: string; count?: number }>): boolean {
  if (!Array.isArray(questions) || questions.length === 0) return false;
  const first = questions[0];
  if (first && typeof first.count === "number") return first.count > 0;
  return true;
}

async function fetchAllPublicRows<T>(
  label: string,
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await buildQuery(from, from + pageSize - 1);
    if (error) {
      console.error(`[content.server] ${label} query failed at offset ${from}:`, error);
      break;
    }
    if (!data || data.length === 0) break;
    out.push(...data);
    if (data.length < pageSize) break;
  }
  return out;
}

  const [{ data: subjects }, { data: chapters }, lessons, tests] =
    await Promise.all([
      supabase
        .from("subjects")
        .select("id, slug, name, class_level, description, order_index")
        .eq("published", true)
        .order("order_index"),
      supabase
        .from("chapters")
        .select("id, subject_id, slug, title, description, order_index")
        .eq("published", true)
        .order("order_index"),
      fetchAllPublicRows<any>("lessons", (from, to) =>
        supabase
          .from("lessons")
          .select("id, chapter_id, title, order_index, kind, duration_minutes, audio_url, video_url, pdf_url, summary")
          .eq("published", true)
          .order("order_index")
          .order("id")
          .range(from, to),
      ),
      fetchAllPublicRows<any>("tests", (from, to) =>
        supabase
          .from("tests")
          .select("id, chapter_id, title, description, questions(count)")
          .eq("published", true)
          .order("id")
          .range(from, to),
      ),
    ]);

  // Public catalogue strictly excludes private/family classes (e.g. Class 5)
  const visibleSubjects = (subjects ?? []).filter(
    (s) => s.class_level >= 9 && s.class_level <= 12 && !privateClasses.has(s.class_level),
  );

  return visibleSubjects.map((subject) => ({
    id: subject.id,
    slug: subject.slug,
    name: subject.name,
    class_level: subject.class_level,
    description: subject.description,
    order_index: subject.order_index ?? 0,
    chapters: (chapters ?? [])
      .filter((chapter) => chapter.subject_id === subject.id)
      .map((chapter) => {
        const ownLessons = (lessons ?? [])
          .filter((l) => l.chapter_id === chapter.id)
          .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
          .map((l) => {
            const sched = parseLessonSchedule(l.summary);
            const lessonTest = (tests as Array<{ id: string; chapter_id: string; description: string | null; questions?: Array<{ id?: string; count?: number }> }> ?? []).find(
              (t) =>
                t.chapter_id === chapter.id &&
                t.description?.startsWith(`lesson:${l.id}`) &&
                hasTestQuestions(t.questions),
            );
            return {
              id: l.id,
              chapter_id: l.chapter_id,
              title: l.title,
              order_index: l.order_index ?? 0,
              kind: l.kind ?? "concept",
              duration_minutes: l.duration_minutes ?? null,
              duration_seconds: parseLessonDurationSeconds(l.summary),
              hasAudio: Boolean(l.audio_url && String(l.audio_url).trim().length > 0),
              hasVideo: hasNonEmptyVideo(l.video_url),
              hasPdf: Boolean(l.pdf_url && String(l.pdf_url).trim().length > 0),
              hasSummary: Boolean(sched.cleanSummary),
              hasQuiz: Boolean(lessonTest),
              testId: lessonTest?.id ?? null,
              scheduled_at: sched.scheduledAt,
              isScheduled: sched.isScheduled,
            };
          });

        return {
          id: chapter.id,
          slug: chapter.slug,
          title: chapter.title,
          description: chapter.description ? cleanPlainDescription(chapter.description) : null,
          order_index: chapter.order_index,
          lessonCount: ownLessons.length,
          testId:
            (tests as Array<{ id: string; chapter_id: string; title?: string | null; description: string | null; questions?: Array<{ id?: string; count?: number }> }> ?? []).find(
              (t) =>
                t.chapter_id === chapter.id &&
                !t.description?.startsWith("lesson:") &&
                !t.title?.includes("[CHALLENGE:") &&
                !t.description?.includes('"challenge"') &&
                hasTestQuestions(t.questions),
            )?.id ?? null,
          lessons: ownLessons,
        };
      }),
  }))
  .sort((a, b) => {
    if (a.class_level !== b.class_level) return a.class_level - b.class_level;
    const aLessons = a.chapters.reduce((sum, ch) => sum + ch.lessonCount, 0);
    const bLessons = b.chapters.reduce((sum, ch) => sum + ch.lessonCount, 0);
    const aHas = a.chapters.length > 0 && aLessons > 0 ? 1 : 0;
    const bHas = b.chapters.length > 0 && bLessons > 0 ? 1 : 0;
    if (aHas !== bHas) return bHas - aHas; // subjects with active lessons first
    return (a.order_index ?? 0) - (b.order_index ?? 0);
  });
}

export async function fetchChapterBySlug(slug: string) {
  const [supabase, privateClasses] = await Promise.all([
    Promise.resolve(createPublicClient()),
    getPrivateClasses(),
  ]);

  const { data: chapter } = await supabase
    .from("chapters")
    .select("*, subjects(name, slug, class_level)")
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle();

  if (!chapter) return null;
  const chapterClass = (chapter.subjects as { class_level?: number } | null)?.class_level;
  if (typeof chapterClass === "number" && (privateClasses.has(chapterClass) || chapterClass < 9 || chapterClass > 12)) {
    return null;
  }

  const [{ data: lessons }, { data: allTests }, { data: siblingChapters }] = await Promise.all([
    supabase
      .from("lessons")
      .select("*")
      .eq("chapter_id", chapter.id)
      .eq("published", true)
      .order("order_index"),
    supabase
      .from("tests")
      .select("id, title, description, duration_minutes, questions(id)")
      .eq("chapter_id", chapter.id)
      .eq("published", true),
    supabase
      .from("chapters")
      .select("id, title, slug, order_index, lessons(id, audio_url, published)")
      .eq("subject_id", chapter.subject_id)
      .eq("published", true)
      .order("order_index"),
  ]);

  type TestRecord = {
    id: string;
    title: string;
    description: string | null;
    duration_minutes: number | null;
    questions?: Array<{ id: string }>;
  };

  const list = lessons ?? [];
  const testsList = (allTests as TestRecord[] | null) ?? [];
  const firstId = list[0]?.id ?? null;

  // Chapter-level test is the test NOT tagged with a specific lesson, NOT a social challenge, AND containing questions:
  const chapterTestRecord =
    testsList.find(
      (t) =>
        !t.description?.startsWith("lesson:") &&
        !t.title?.includes("[CHALLENGE:") &&
        !t.description?.includes('"challenge"') &&
        Array.isArray(t.questions) &&
        t.questions.length > 0,
    ) ?? null;

  const chapterTest = chapterTestRecord
    ? {
        id: chapterTestRecord.id,
        title: chapterTestRecord.title,
        duration_minutes: chapterTestRecord.duration_minutes,
      }
    : null;

  // Media URLs are never sent to the browser here — they are released per lesson
  // by getLessonAccess once the lesson is free or unlocked with credits.
  const safeLessons = list.map(({ audio_url, video_url, pdf_url, ...rest }) => {
    const lessonTest =
      testsList.find(
        (t) =>
          t.description?.startsWith(`lesson:${rest.id}`) &&
          Array.isArray(t.questions) &&
          t.questions.length > 0,
      ) ?? null;
    const sched = parseLessonSchedule(rest.summary);
    return {
      ...rest,
      summary: sched.cleanSummary,
      duration_seconds: parseLessonDurationSeconds(rest.summary),
      scheduled_at: sched.scheduledAt,
      isScheduled: sched.isScheduled,
      hasAudio: Boolean(audio_url),
      hasVideo: Boolean(video_url),
      hasPdf: Boolean(pdf_url),
      isFree: rest.id === firstId && !sched.isScheduled,
      test: lessonTest ? { id: lessonTest.id, title: lessonTest.title, duration_minutes: lessonTest.duration_minutes } : null,
    };
  });

  const safeSiblingChapters = ((siblingChapters as any[]) ?? []).map((sc: any) => ({
    id: sc.id,
    title: sc.title,
    slug: sc.slug,
    order_index: sc.order_index,
    hasAudio: Array.isArray(sc.lessons) && sc.lessons.some((l: any) => Boolean(l.audio_url) && l.published !== false),
  }));

  return { chapter, lessons: safeLessons, test: chapterTest, siblingChapters: safeSiblingChapters };
}

export async function fetchLeaderboard(userId?: string | null) {
  // Profiles are not publicly readable; the leaderboard exposes only display
  // name, class level and XP via a trusted server-side read.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const [profilesRes, badgesRes, userBadgesRes] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select("id, full_name, total_xp, class_level")
      .eq("onboarding_completed", true)
      .order("total_xp", { ascending: false })
      .limit(25),
    supabaseAdmin
      .from("badges")
      .select("code, name, description, icon")
      .order("code"),
    userId
      ? supabaseAdmin.from("user_badges").select("badge_code").eq("user_id", userId)
      : Promise.resolve({ data: [] }),
  ]);

  const earnedCodes = new Set((userBadgesRes.data ?? []).map((b) => b.badge_code));

  let userRank: { rank: number; xp: number; full_name: string; class_level?: number | null } | null = null;
  if (userId) {
    const { data: myProfile } = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, total_xp, class_level")
      .eq("id", userId)
      .maybeSingle();

    if (myProfile) {
      const { count } = await supabaseAdmin
        .from("profiles")
        .select("*", { count: "exact", head: true })
        .eq("onboarding_completed", true)
        .gt("total_xp", myProfile.total_xp ?? 0);

      userRank = {
        rank: (count ?? 0) + 1,
        xp: myProfile.total_xp ?? 0,
        full_name: myProfile.full_name ?? "You",
        class_level: myProfile.class_level,
      };
    }
  }

  return {
    leaderboard: (profilesRes.data ?? []).map((p) => ({
      id: p.id,
      full_name: p.full_name,
      total_xp: p.total_xp ?? 0,
      class_level: p.class_level,
    })),
    badges: (badgesRes.data ?? []).map((b) => ({
      code: b.code,
      name: b.name,
      description: b.description,
      icon: b.icon,
      earned: earnedCodes.has(b.code),
    })),
    userRank,
  };
}

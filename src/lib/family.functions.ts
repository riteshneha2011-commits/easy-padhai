import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";

async function requireFamilySession(): Promise<boolean> {
  const cookieHeader = getRequestHeader("cookie");
  const { verifyFamilySessionCookie } = await import("./visibility.server");
  return verifyFamilySessionCookie(cookieHeader);
}

function cleanDurationLabel(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /^min(s|utes?)?$/i.test(trimmed)) return null;
  return trimmed;
}

export type FamilyVideoModule = {
  id: string;
  title: string;
  kind: string;
  duration: string | null;
  mode: "iframe" | "native";
  embedSrc: string;
  provider?: string;
};

export const getFamilyCatalog = createServerFn({ method: "GET" }).handler(async () => {
  const ok = await requireFamilySession();
  if (!ok) return null;

  const [
    { supabaseAdmin },
    { getPrivateClasses },
    { parseLessonSchedule },
    { parseLessonVideos },
  ] = await Promise.all([
    import("@/integrations/supabase/client.server"),
    import("./visibility.server"),
    import("./schedule"),
    import("./media"),
  ]);

  const privateClasses = await getPrivateClasses();
  if (privateClasses.size === 0) return { subjects: [] };

  const [{ data: subjects }, { data: chapters }, { data: lessons }, { data: tests }] =
    await Promise.all([
      supabaseAdmin
        .from("subjects")
        .select("id, slug, name, class_level, description, order_index")
        .in("class_level", Array.from(privateClasses))
        .eq("published", true)
        .order("order_index"),
      supabaseAdmin
        .from("chapters")
        .select("id, subject_id, slug, title, description, order_index")
        .eq("published", true)
        .order("order_index"),
      supabaseAdmin
        .from("lessons")
        .select(
          "id, chapter_id, title, order_index, kind, duration_minutes, audio_url, video_url, pdf_url, summary",
        )
        .eq("published", true)
        .order("order_index"),
      supabaseAdmin
        .from("tests")
        .select("id, chapter_id, title, description, questions(id)")
        .eq("published", true),
    ]);

  const testRows = (tests as Array<{
    id: string;
    chapter_id: string;
    title: string;
    description: string | null;
    questions?: Array<{ id: string }>;
  }> | null) ?? [];

  return {
    subjects: (subjects ?? []).map((subject) => ({
      ...subject,
      chapters: (chapters ?? [])
        .filter((c) => c.subject_id === subject.id)
        .map((chapter) => {
          const chapterTests = testRows.filter(
            (t) =>
              t.chapter_id === chapter.id &&
              Array.isArray(t.questions) &&
              t.questions.length > 0,
          );

          const ownLessons = (lessons ?? [])
            .filter((l) => l.chapter_id === chapter.id)
            .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
            .map((l) => {
              const sched = parseLessonSchedule(l.summary);
              const videos = parseLessonVideos(l.video_url);
              const hasQuiz = chapterTests.some((t) =>
                t.description?.startsWith(`lesson:${l.id}`),
              );
              return {
                id: l.id,
                title: l.title,
                kind: l.kind ?? "concept",
                duration_minutes: l.duration_minutes ?? null,
                hasAudio: Boolean(l.audio_url),
                hasVideo: videos.length > 0,
                videoCount: videos.length,
                hasPdf: Boolean(l.pdf_url),
                hasSummary: Boolean(sched.cleanSummary),
                hasQuiz,
              };
            });

          const videoCount = ownLessons.reduce((sum, l) => sum + l.videoCount, 0);
          const audioCount = ownLessons.filter((l) => l.hasAudio).length;
          const summaryCount = ownLessons.filter((l) => l.hasSummary).length;
          const pdfCount = ownLessons.filter((l) => l.hasPdf).length;
          const quizCount = chapterTests.length;
          const hasAnyContent =
            ownLessons.length > 0 ||
            videoCount > 0 ||
            audioCount > 0 ||
            summaryCount > 0 ||
            pdfCount > 0 ||
            quizCount > 0;

          return {
            id: chapter.id,
            slug: chapter.slug,
            title: chapter.title,
            description: hasAnyContent ? chapter.description : null,
            order_index: chapter.order_index ?? 0,
            lessonCount: ownLessons.length,
            videoCount,
            audioCount,
            summaryCount,
            pdfCount,
            quizCount,
            hasAnyContent,
            lessons: ownLessons,
          };
        }),
    })),
  };
});

export const getFamilyChapter = createServerFn({ method: "GET" })
  .inputValidator((data: { slug: string }) => data)
  .handler(async ({ data }) => {
    const ok = await requireFamilySession();
    if (!ok) return null;

    const [
      { supabaseAdmin },
      { getPrivateClasses },
      { parseLessonSchedule },
      { parseLessonVideos, classifyMedia },
    ] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./visibility.server"),
      import("./schedule"),
      import("./media"),
    ]);

    const privateClasses = await getPrivateClasses();
    const { data: chapter } = await supabaseAdmin
      .from("chapters")
      .select("*, subjects(name, slug, class_level)")
      .eq("slug", data.slug)
      .eq("published", true)
      .maybeSingle();

    if (!chapter) return null;
    const cls = (chapter.subjects as { class_level?: number } | null)?.class_level;
    if (typeof cls !== "number" || !privateClasses.has(cls)) return null;

    const [{ data: lessons }, { data: tests }] = await Promise.all([
      supabaseAdmin
        .from("lessons")
        .select("*")
        .eq("chapter_id", chapter.id)
        .eq("published", true)
        .order("order_index"),
      supabaseAdmin
        .from("tests")
        .select(
          "id, title, description, duration_minutes, questions(id, prompt, options, correct_index, explanation, topic)",
        )
        .eq("chapter_id", chapter.id)
        .eq("published", true),
    ]);

    const validTests = (
      (tests as Array<{
        id: string;
        title: string;
        description: string | null;
        duration_minutes: number | null;
        questions?: Array<{
          id: string;
          prompt: string;
          options: string[];
          correct_index: number;
          explanation: string | null;
          topic: string | null;
        }>;
      }> | null) ?? []
    ).filter((t) => Array.isArray(t.questions) && t.questions.length > 0);

    const chapterTests = validTests.filter((t) => !t.description?.startsWith("lesson:"));

    return {
      chapter,
      lessons: (lessons ?? []).map(({ audio_url, video_url, pdf_url, ...rest }) => {
        const sched = parseLessonSchedule(rest.summary);
        const rawVideos = parseLessonVideos(video_url);
        const videos: FamilyVideoModule[] = rawVideos.map((v, idx) => {
          const classified = classifyMedia(v.url, "video");
          return {
            id: v.id || `v-${idx}`,
            title: v.title || `Video ${idx + 1}`,
            kind: v.kind || "explainer",
            duration: cleanDurationLabel(v.duration),
            mode: classified.mode === "iframe" ? "iframe" : "native",
            embedSrc: classified.src,
            provider: classified.mode === "iframe" ? classified.provider : undefined,
          };
        });

        const lessonTests = validTests.filter((t) =>
          t.description?.startsWith(`lesson:${rest.id}`),
        );

        return {
          ...rest,
          summary: sched.cleanSummary,
          hasAudio: Boolean(audio_url),
          hasVideo: videos.length > 0,
          hasPdf: Boolean(pdf_url),
          hasSummary: Boolean(sched.cleanSummary),
          videos,
          // Serve private family audio/pdf strictly via authenticated cookie-gated proxy routes
          audioProxyUrl: audio_url ? `/family/audio/${rest.id}` : null,
          pdfProxyUrl: pdf_url ? `/family/pdf/${rest.id}` : null,
          tests: lessonTests,
        };
      }),
      chapterTests,
    };
  });

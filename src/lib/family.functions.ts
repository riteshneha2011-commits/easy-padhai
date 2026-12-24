import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";

async function requireFamilySession(): Promise<boolean> {
  const cookieHeader = getRequestHeader("cookie");
  const { verifyFamilySessionCookie } = await import("./visibility.server");
  return verifyFamilySessionCookie(cookieHeader);
}

export const getFamilyCatalog = createServerFn({ method: "GET" }).handler(async () => {
  const ok = await requireFamilySession();
  if (!ok) return null;

  const [{ supabaseAdmin }, { getPrivateClasses }, { parseLessonSchedule }] = await Promise.all([
    import("@/integrations/supabase/client.server"),
    import("./visibility.server"),
    import("./schedule"),
  ]);

  const privateClasses = await getPrivateClasses();
  if (privateClasses.size === 0) return { subjects: [] };

  const [{ data: subjects }, { data: chapters }, { data: lessons }] = await Promise.all([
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
      .select("id, chapter_id, title, order_index, kind, duration_minutes, audio_url, video_url, pdf_url, summary")
      .eq("published", true)
      .order("order_index"),
  ]);

  return {
    subjects: (subjects ?? []).map((subject) => ({
      ...subject,
      chapters: (chapters ?? [])
        .filter((c) => c.subject_id === subject.id)
        .map((chapter) => {
          const ownLessons = (lessons ?? [])
            .filter((l) => l.chapter_id === chapter.id)
            .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
            .map((l) => {
              const sched = parseLessonSchedule(l.summary);
              return {
                id: l.id,
                title: l.title,
                kind: l.kind ?? "concept",
                duration_minutes: l.duration_minutes ?? null,
                hasAudio: Boolean(l.audio_url),
                hasSummary: Boolean(sched.cleanSummary),
              };
            });
          return {
            id: chapter.id,
            slug: chapter.slug,
            title: chapter.title,
            description: chapter.description,
            order_index: chapter.order_index ?? 0,
            lessonCount: ownLessons.length,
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

    const [{ supabaseAdmin }, { getPrivateClasses }, { parseLessonSchedule }] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./visibility.server"),
      import("./schedule"),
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
        .select("id, title, description, duration_minutes, questions(id, prompt, options, correct_index, explanation, topic)")
        .eq("chapter_id", chapter.id)
        .eq("published", true),
    ]);

    return {
      chapter,
      lessons: (lessons ?? []).map(({ audio_url, video_url, pdf_url, ...rest }) => {
        const sched = parseLessonSchedule(rest.summary);
        return {
          ...rest,
          summary: sched.cleanSummary,
          hasAudio: Boolean(audio_url),
          hasVideo: Boolean(video_url),
          hasPdf: Boolean(pdf_url),
          // Serve private family audio via authenticated server proxy route
          audioProxyUrl: audio_url ? `/family/audio/${rest.id}` : null,
        };
      }),
      tests: tests ?? [],
    };
  });

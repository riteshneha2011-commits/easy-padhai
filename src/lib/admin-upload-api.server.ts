import crypto from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  fetchAdminCatalog,
  upsertSubject,
  upsertChapter,
  upsertLesson,
  upsertTest,
  insertQuestions,
  createAdminSignedUploadUrl,
} from "./admin.server";
import { invalidateCatalogCache } from "./content.server";
import { injectLessonDurationSeconds, parseLessonDurationSeconds } from "./schedule";
import type { DraftQuestion } from "./questions-parse";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_FOLDERS = new Set(["audio", "pdf", "images", "videos"]);

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a).digest();
  const hashB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function checkBearerAuth(request: Request): Response | null {
  const configuredKey = process.env.ADMIN_UPLOAD_API_KEY?.trim();
  if (!configuredKey || configuredKey.length < 16) {
    return jsonResponse(
      { ok: false, error: "ADMIN_UPLOAD_API_KEY is not configured on the server." },
      503,
    );
  }

  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) {
    return jsonResponse({ ok: false, error: "Missing Bearer authorization token." }, 401);
  }

  const token = header.slice(7).trim();
  if (!token || !constantTimeEqual(token, configuredKey)) {
    return jsonResponse({ ok: false, error: "Invalid authorization token." }, 401);
  }
  return null;
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const raw = await request.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    return raw as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Safely replaces all questions for a quiz (never appends).
 * Saves a snapshot of existing rows first and restores them if the insert fails.
 */
async function replaceQuizQuestions(testId: string, questions: DraftQuestion[]): Promise<number> {
  const { data: prevRows, error: readErr } = await supabaseAdmin
    .from("questions")
    .select("prompt, options, correct_index, explanation, topic, difficulty, order_index")
    .eq("test_id", testId)
    .order("order_index");

  if (readErr) throw new Error(readErr.message);

  const { error: delErr } = await supabaseAdmin
    .from("questions")
    .delete()
    .eq("test_id", testId);

  if (delErr) throw new Error(delErr.message);

  try {
    const res = await insertQuestions(testId, questions);
    return res.inserted;
  } catch (insertErr) {
    if (prevRows && prevRows.length > 0) {
      await supabaseAdmin
        .from("questions")
        .insert(prevRows.map((r) => ({ ...r, test_id: testId })));
    }
    throw insertErr;
  }
}

export async function handleAdminUploadApi(request: Request): Promise<Response> {
  const authError = checkBearerAuth(request);
  if (authError) return authError;

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");

  try {
    // 1. GET /api/admin/catalog?class=11&subject=physics&chapter=<slug>
    if (request.method === "GET" && path === "/api/admin/catalog") {
      const catalog = await fetchAdminCatalog();
      const classFilter = url.searchParams.get("class");
      const subjectFilter = url.searchParams.get("subject")?.trim().toLowerCase();
      const chapterFilter = url.searchParams.get("chapter")?.trim().toLowerCase();

      let subjects = catalog.subjects;
      if (classFilter && !Number.isNaN(Number(classFilter))) {
        const cls = Number(classFilter);
        subjects = subjects.filter((s) => s.class_level === cls);
      }
      if (subjectFilter) {
        subjects = subjects.filter(
          (s) =>
            s.slug?.toLowerCase() === subjectFilter ||
            s.name?.toLowerCase().includes(subjectFilter),
        );
      }
      const subIds = new Set(subjects.map((s) => s.id));

      let chapters = catalog.chapters.filter((c) => subIds.has(c.subject_id));
      if (chapterFilter) {
        chapters = chapters.filter(
          (c) =>
            c.slug?.toLowerCase() === chapterFilter ||
            c.title?.toLowerCase().includes(chapterFilter),
        );
      }
      const chapIds = new Set(chapters.map((c) => c.id));
      const lessons = catalog.lessons
        .filter((l) => chapIds.has(l.chapter_id))
        .map((l) => ({
          ...l,
          duration_seconds: parseLessonDurationSeconds(l.summary),
        }));
      const tests = catalog.tests.filter((t) => chapIds.has(t.chapter_id));

      return jsonResponse({ ok: true, subjects, chapters, lessons, tests });
    }

    // 1b. GET /api/admin/quiz-questions?test_id=<uuid>
    if (request.method === "GET" && path === "/api/admin/quiz-questions") {
      const testId = url.searchParams.get("test_id")?.trim() || "";
      if (!UUID_RE.test(testId)) {
        return jsonResponse({ ok: false, error: "Valid test_id (UUID) is required." }, 400);
      }
      const { data: rows, error } = await supabaseAdmin
        .from("questions")
        .select("id, prompt, options, correct_index, explanation, topic, difficulty, order_index")
        .eq("test_id", testId)
        .order("order_index", { ascending: true });
      if (error) throw new Error(error.message);
      const questions = (rows ?? []).map((r) => ({
        id: r.id,
        prompt: r.prompt,
        options: r.options,
        correctIndex: r.correct_index,
        explanation: r.explanation ?? "",
        topic: r.topic ?? "",
        difficulty: r.difficulty ?? "medium",
        order_index: r.order_index,
      }));
      return jsonResponse({ ok: true, test_id: testId, questions });
    }

    // 1b. POST /api/admin/subjects -> create/update subject shell (idempotent on slug)
    if (request.method === "POST" && path === "/api/admin/subjects") {
      const body = await readJsonBody(request);
      if (!body) return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);

      const id = typeof body.id === "string" && UUID_RE.test(body.id) ? body.id : undefined;
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const slug = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
      const classLevel =
        typeof body.class_level === "number" && Number.isInteger(body.class_level)
          ? body.class_level
          : undefined;
      const orderIndex =
        typeof body.order_index === "number" && Number.isInteger(body.order_index)
          ? body.order_index
          : undefined;

      if (!name || !slug) {
        return jsonResponse({ ok: false, error: "name and slug are required." }, 400);
      }
      if (classLevel !== undefined && (classLevel < 1 || classLevel > 12)) {
        return jsonResponse({ ok: false, error: "class_level must be between 1 and 12." }, 400);
      }

      if (!id) {
        const { data: existing } = await supabaseAdmin
          .from("subjects")
          .select("*")
          .eq("slug", slug)
          .maybeSingle();
        if (existing) {
          return jsonResponse({ ok: true, deduplicated: true, subject: existing }, 200);
        }
      }

      const subject = await upsertSubject({
        id,
        name,
        slug,
        class_level: classLevel,
        description: typeof body.description === "string" ? body.description.trim() : undefined,
        accent: typeof body.accent === "string" ? body.accent.trim() : undefined,
        order_index: orderIndex,
        published: typeof body.published === "boolean" ? body.published : true,
      });
      invalidateCatalogCache();
      return jsonResponse({ ok: true, subject }, id ? 200 : 201);
    }

    // 1c. POST /api/admin/chapters -> create/update chapter shell (idempotent on subject_id + slug)
    if (request.method === "POST" && path === "/api/admin/chapters") {
      const body = await readJsonBody(request);
      if (!body) return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);

      const id = typeof body.id === "string" && UUID_RE.test(body.id) ? body.id : undefined;
      const subjectId = typeof body.subject_id === "string" ? body.subject_id.trim() : "";
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const slug = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
      const orderIndex =
        typeof body.order_index === "number" && Number.isInteger(body.order_index)
          ? body.order_index
          : undefined;

      if (!UUID_RE.test(subjectId)) {
        return jsonResponse({ ok: false, error: "Valid subject_id (UUID) is required." }, 400);
      }
      if (!title || !slug) {
        return jsonResponse({ ok: false, error: "title and slug are required." }, 400);
      }

      if (!id) {
        const { data: existing } = await supabaseAdmin
          .from("chapters")
          .select("*")
          .eq("subject_id", subjectId)
          .eq("slug", slug)
          .maybeSingle();
        if (existing) {
          return jsonResponse({ ok: true, deduplicated: true, chapter: existing }, 200);
        }
      }

      const chapter = await upsertChapter({
        id,
        subject_id: subjectId,
        title,
        slug,
        description: typeof body.description === "string" ? body.description.trim() : undefined,
        order_index: orderIndex,
        published: typeof body.published === "boolean" ? body.published : true,
      });
      invalidateCatalogCache();
      return jsonResponse({ ok: true, chapter }, id ? 200 : 201);
    }

    // 2. POST /api/admin/upload-url -> presigned R2/Storage PUT URL
    if (request.method === "POST" && path === "/api/admin/upload-url") {
      const body = await readJsonBody(request);
      if (!body) return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);

      const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
      const folder = typeof body.folder === "string" ? body.folder.trim().toLowerCase() : "audio";
      const contentType =
        typeof body.contentType === "string" && body.contentType.trim()
          ? body.contentType.trim()
          : folder === "audio"
          ? "audio/mpeg"
          : folder === "pdf"
          ? "application/pdf"
          : "application/octet-stream";

      if (!fileName) {
        return jsonResponse({ ok: false, error: "fileName is required." }, 400);
      }
      if (!ALLOWED_FOLDERS.has(folder)) {
        return jsonResponse(
          { ok: false, error: "folder must be one of: audio, pdf, images, videos." },
          400,
        );
      }

      const signed = await createAdminSignedUploadUrl({ fileName, folder, contentType });
      return jsonResponse({ ok: true, ...signed });
    }

    // 3. POST /api/admin/lessons -> create/update lesson (idempotent on chapter_id + order_index; draft by default)
    if (request.method === "POST" && path === "/api/admin/lessons") {
      const body = await readJsonBody(request);
      if (!body) return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);

      const id = typeof body.id === "string" && UUID_RE.test(body.id) ? body.id : undefined;
      const chapterId = typeof body.chapter_id === "string" ? body.chapter_id.trim() : "";
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const orderIndex =
        typeof body.order_index === "number" && Number.isInteger(body.order_index)
          ? body.order_index
          : undefined;

      if (!UUID_RE.test(chapterId)) {
        return jsonResponse({ ok: false, error: "Valid chapter_id (UUID) is required." }, 400);
      }
      if (!title) {
        return jsonResponse({ ok: false, error: "title is required." }, 400);
      }

      // Idempotency guard: if no id supplied and chapter_id + order_index already exist, return existing row
      if (!id && orderIndex !== undefined) {
        const { data: existing } = await supabaseAdmin
          .from("lessons")
          .select("*")
          .eq("chapter_id", chapterId)
          .eq("order_index", orderIndex)
          .maybeSingle();

        if (existing) {
          return jsonResponse({ ok: true, deduplicated: true, lesson: existing }, 200);
        }
      }

      // Support exact duration_seconds OR decimal duration_minutes (e.g. 22.6 -> 1356s)
      let durationSeconds: number | null = null;
      if (typeof body.duration_seconds === "number" && Number.isFinite(body.duration_seconds) && body.duration_seconds > 0) {
        durationSeconds = Math.round(body.duration_seconds);
      } else if (typeof body.duration_minutes === "number" && Number.isFinite(body.duration_minutes) && body.duration_minutes > 0) {
        durationSeconds = Math.round(body.duration_minutes * 60);
      }

      let baseSummary = typeof body.summary === "string" ? body.summary : undefined;
      if (id && baseSummary === undefined && durationSeconds !== null) {
        const { data: cur } = await supabaseAdmin
          .from("lessons")
          .select("summary")
          .eq("id", id)
          .maybeSingle();
        baseSummary = cur?.summary ?? "";
      }
      const enrichedSummary =
        durationSeconds !== null
          ? injectLessonDurationSeconds(baseSummary, durationSeconds)
          : baseSummary;

      const lesson = await upsertLesson({
        id,
        chapter_id: chapterId,
        title,
        kind: typeof body.kind === "string" && body.kind.trim() ? body.kind.trim() : "audio",
        audio_url: typeof body.audio_url === "string" ? body.audio_url.trim() || null : undefined,
        video_url: typeof body.video_url === "string" ? body.video_url.trim() || null : undefined,
        pdf_url: typeof body.pdf_url === "string" ? body.pdf_url.trim() || null : undefined,
        summary: enrichedSummary,
        duration_minutes:
          durationSeconds !== null
            ? Math.max(1, Math.round(durationSeconds / 60))
            : undefined,
        order_index: orderIndex,
        // Safe default: draft unless caller explicitly passes published: true
        published: typeof body.published === "boolean" ? body.published : false,
        scheduled_at: typeof body.scheduled_at === "string" ? body.scheduled_at : undefined,
        notify_students:
          typeof body.notify_students === "boolean" ? body.notify_students : false,
      });

      invalidateCatalogCache();
      return jsonResponse(
        {
          ok: true,
          lesson: {
            ...lesson,
            duration_seconds: parseLessonDurationSeconds(lesson.summary) ?? durationSeconds,
          },
        },
        id ? 200 : 201,
      );
    }

    // 4. POST /api/admin/quizzes -> create/update quiz (replaces questions on update; idempotent per lesson_id)
    if (request.method === "POST" && path === "/api/admin/quizzes") {
      const body = await readJsonBody(request);
      if (!body) return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);

      const id = typeof body.id === "string" && UUID_RE.test(body.id) ? body.id : undefined;
      const chapterId = typeof body.chapter_id === "string" ? body.chapter_id.trim() : "";
      const lessonId =
        typeof body.lesson_id === "string" && UUID_RE.test(body.lesson_id)
          ? body.lesson_id
          : null;
      const title = typeof body.title === "string" ? body.title.trim() : "";

      if (!UUID_RE.test(chapterId)) {
        return jsonResponse({ ok: false, error: "Valid chapter_id (UUID) is required." }, 400);
      }
      if (!title) {
        return jsonResponse({ ok: false, error: "title is required." }, 400);
      }

      // Idempotency guard: if no id supplied and a quiz for this lesson_id already exists, return it
      if (!id && lessonId) {
        const { data: existingTests } = await supabaseAdmin
          .from("tests")
          .select("*, questions(id)")
          .eq("chapter_id", chapterId)
          .ilike("description", `lesson:${lessonId}%`);

        if (existingTests && existingTests.length > 0) {
          return jsonResponse(
            {
              ok: true,
              deduplicated: true,
              test: existingTests[0],
              insertedQuestions: 0,
            },
            200,
          );
        }
      }

      const hasQuestionsField = Array.isArray(body.questions);
      const parsedQuestions: DraftQuestion[] = [];
      if (hasQuestionsField) {
        for (const q of body.questions as unknown[]) {
          if (!q || typeof q !== "object") continue;
          const item = q as Record<string, unknown>;
          const prompt = typeof item.prompt === "string" ? item.prompt.trim() : "";
          const options = Array.isArray(item.options)
            ? item.options.map((o) => String(o ?? "").trim()).filter(Boolean)
            : [];
          const rawCorrect =
            typeof item.correctIndex === "number"
              ? item.correctIndex
              : typeof item.correct_index === "number"
              ? item.correct_index
              : -1;
          if (!prompt || options.length < 2 || rawCorrect < 0 || rawCorrect >= options.length) {
            return jsonResponse(
              {
                ok: false,
                error:
                  "Each question requires prompt, at least 2 options, and a valid correctIndex (0-based).",
              },
              400,
            );
          }
          parsedQuestions.push({
            prompt,
            options,
            correctIndex: rawCorrect,
            explanation: typeof item.explanation === "string" ? item.explanation : "",
            topic: typeof item.topic === "string" ? item.topic : "",
            difficulty: typeof item.difficulty === "string" ? item.difficulty : "medium",
          });
        }
      }

      // Preserve existing description (e.g. lesson:<id>) when publishing by id without re-sending lesson_id
      let effectiveLessonId = lessonId;
      let effectiveDescription = typeof body.description === "string" ? body.description : null;
      if (id && !lessonId && effectiveDescription === null) {
        const { data: existingTest } = await supabaseAdmin
          .from("tests")
          .select("description")
          .eq("id", id)
          .maybeSingle();
        if (existingTest?.description) {
          effectiveDescription = existingTest.description;
          if (effectiveDescription.startsWith("lesson:")) {
            effectiveLessonId = null; // keep exact existing description untouched
          }
        }
      }

      const test = await upsertTest({
        id,
        chapter_id: chapterId,
        lesson_id: effectiveLessonId,
        title,
        description: effectiveDescription,
        duration_minutes:
          typeof body.duration_minutes === "number" && Number.isFinite(body.duration_minutes)
            ? Math.max(1, Math.round(body.duration_minutes))
            : 20,
        // Safe default: draft unless caller explicitly passes published: true
        published: typeof body.published === "boolean" ? body.published : false,
      });

      // Replace (never append!) when `questions` is provided; keep existing intact when omitted
      let insertedQuestions = 0;
      if (hasQuestionsField) {
        if (id) {
          insertedQuestions = await replaceQuizQuestions(test.id, parsedQuestions);
        } else if (parsedQuestions.length > 0) {
          const res = await insertQuestions(test.id, parsedQuestions);
          insertedQuestions = res.inserted;
        }
      }

      invalidateCatalogCache();
      return jsonResponse({ ok: true, test, insertedQuestions }, id ? 200 : 201);
    }

    return jsonResponse({ ok: false, error: "Endpoint not found." }, 404);
  } catch (err) {
    console.error("[admin-upload-api]", err);
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : "Internal server error." },
      500,
    );
  }
}

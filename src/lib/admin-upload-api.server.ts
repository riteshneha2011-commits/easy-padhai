import crypto from "node:crypto";
import {
  fetchAdminCatalog,
  upsertLesson,
  upsertTest,
  insertQuestions,
  createAdminSignedUploadUrl,
} from "./admin.server";
import { invalidateCatalogCache } from "./content.server";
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
      const lessons = catalog.lessons.filter((l) => chapIds.has(l.chapter_id));
      const tests = catalog.tests.filter((t) => chapIds.has(t.chapter_id));

      return jsonResponse({ ok: true, subjects, chapters, lessons, tests });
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

    // 3. POST /api/admin/lessons -> create/update lesson (draft by default)
    if (request.method === "POST" && path === "/api/admin/lessons") {
      const body = await readJsonBody(request);
      if (!body) return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);

      const id = typeof body.id === "string" && UUID_RE.test(body.id) ? body.id : undefined;
      const chapterId = typeof body.chapter_id === "string" ? body.chapter_id.trim() : "";
      const title = typeof body.title === "string" ? body.title.trim() : "";
      if (!UUID_RE.test(chapterId)) {
        return jsonResponse({ ok: false, error: "Valid chapter_id (UUID) is required." }, 400);
      }
      if (!title) {
        return jsonResponse({ ok: false, error: "title is required." }, 400);
      }

      const lesson = await upsertLesson({
        id,
        chapter_id: chapterId,
        title,
        kind: typeof body.kind === "string" && body.kind.trim() ? body.kind.trim() : "audio",
        audio_url: typeof body.audio_url === "string" ? body.audio_url.trim() || null : undefined,
        video_url: typeof body.video_url === "string" ? body.video_url.trim() || null : undefined,
        pdf_url: typeof body.pdf_url === "string" ? body.pdf_url.trim() || null : undefined,
        summary: typeof body.summary === "string" ? body.summary : undefined,
        duration_minutes:
          typeof body.duration_minutes === "number" && Number.isFinite(body.duration_minutes)
            ? Math.max(1, Math.round(body.duration_minutes))
            : undefined,
        order_index:
          typeof body.order_index === "number" && Number.isInteger(body.order_index)
            ? body.order_index
            : undefined,
        // Safe default: draft unless caller explicitly passes published: true
        published: typeof body.published === "boolean" ? body.published : false,
        scheduled_at: typeof body.scheduled_at === "string" ? body.scheduled_at : undefined,
        notify_students:
          typeof body.notify_students === "boolean" ? body.notify_students : false,
      });

      invalidateCatalogCache();
      return jsonResponse({ ok: true, lesson }, id ? 200 : 201);
    }

    // 4. POST /api/admin/quizzes -> create/update quiz + optional questions batch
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

      const rawQuestions = Array.isArray(body.questions) ? body.questions : [];
      const parsedQuestions: DraftQuestion[] = [];
      for (const q of rawQuestions) {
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

      const test = await upsertTest({
        id,
        chapter_id: chapterId,
        lesson_id: lessonId,
        title,
        description: typeof body.description === "string" ? body.description : null,
        duration_minutes:
          typeof body.duration_minutes === "number" && Number.isFinite(body.duration_minutes)
            ? Math.max(1, Math.round(body.duration_minutes))
            : 20,
        // Safe default: draft unless caller explicitly passes published: true
        published: typeof body.published === "boolean" ? body.published : false,
      });

      let insertedQuestions = 0;
      if (parsedQuestions.length > 0) {
        const res = await insertQuestions(test.id, parsedQuestions);
        insertedQuestions = res.inserted;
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

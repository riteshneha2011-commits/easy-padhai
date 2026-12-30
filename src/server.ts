import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

const PUBLIC_EDGE_CACHE_PATHS = new Set([
  "/",
  "/about",
  "/learn",
  "/wallet",
  "/privacy",
  "/terms",
  "/leaderboard",
]);

function maybeApplyEdgeCacheHeaders(request: Request, response: Response): Response {
  if (request.method !== "GET" || response.status !== 200) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) return response;

  const url = new URL(request.url);
  const isPublicChapterPage =
    url.pathname.startsWith("/learn/") && url.pathname.length > "/learn/".length;
  if (!PUBLIC_EDGE_CACHE_PATHS.has(url.pathname) && !isPublicChapterPage) return response;

  const authHeader = request.headers.get("authorization");
  const cookieHeader = request.headers.get("cookie") ?? "";
  if (authHeader || cookieHeader.includes("sb-")) return response;

  const headers = new Headers(response.headers);
  // Private family pages must never be cached publicly and must be noindex
  if (url.pathname === "/family" || url.pathname.startsWith("/family/")) {
    headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate");
    headers.set("X-Robots-Tag", "noindex, nofollow");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const cacheValue = "public, max-age=0, s-maxage=60, stale-while-revalidate=60";
  headers.set("Cache-Control", cacheValue);
  headers.set("CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=60");
  headers.set("Vercel-CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=60");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function handleSitemapRequest(request: Request): Promise<Response> {
  const origin = new URL(request.url).origin;
  const { fetchCatalog } = await import("./lib/content.server");
  const catalog = await fetchCatalog();

  const urls: string[] = [
    `${origin}/`,
    `${origin}/learn`,
    `${origin}/about`,
    `${origin}/wallet`,
    `${origin}/privacy`,
    `${origin}/terms`,
  ];

  for (const subject of catalog) {
    if (subject.class_level < 9 || subject.class_level > 12) continue;
    for (const chapter of subject.chapters) {
      if (chapter.lessonCount <= 0) continue;
      urls.push(`${origin}/learn/${encodeURIComponent(chapter.slug)}`);
    }
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((u) => `  <url><loc>${escapeXml(u)}</loc></url>`),
    "</urlset>",
  ].join("\n");

  return new Response(xml, {
    status: 200,
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=60",
      "CDN-Cache-Control": "public, s-maxage=60, stale-while-revalidate=60",
      "Vercel-CDN-Cache-Control": "public, s-maxage=60, stale-while-revalidate=60",
    },
  });
}

async function handleFamilyTokenExchange(request: Request, rawToken: string): Promise<Response> {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  const isHttps = new URL(request.url).protocol === "https:";
  const { validateFamilyTokenAndCreateCookie, buildFamilySetCookie } = await import(
    "./lib/visibility.server"
  );
  const result = await validateFamilyTokenAndCreateCookie(rawToken, ip);
  if (!result.ok) {
    // Generic 404 — never reveal whether private content exists
    return new Response("Not found", {
      status: result.rateLimited ? 429 : 404,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: "/family",
      "Set-Cookie": buildFamilySetCookie(result.cookieValue, result.maxAge, isHttps),
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

async function handleFamilyMediaProxy(
  request: Request,
  lessonId: string,
  kind: "audio" | "pdf",
): Promise<Response> {
  const { verifyFamilySessionCookie, getPrivateClasses } = await import("./lib/visibility.server");
  const authorized = await verifyFamilySessionCookie(request.headers.get("cookie"));
  if (!authorized || !/^[0-9a-f-]{36}$/i.test(lessonId)) {
    return new Response("Not found", {
      status: 404,
      headers: {
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  }

  const [{ supabaseAdmin }, { resolveR2Url }] = await Promise.all([
    import("@/integrations/supabase/client.server"),
    import("./lib/r2.server"),
  ]);

  const { data: lesson } = await supabaseAdmin
    .from("lessons")
    .select("id, chapter_id, audio_url, pdf_url, published, chapters(subject_id, subjects(class_level))")
    .eq("id", lessonId)
    .eq("published", true)
    .maybeSingle();

  const privateClasses = await getPrivateClasses();
  const classLevel = (
    lesson?.chapters as { subjects?: { class_level?: number } | null } | null
  )?.subjects?.class_level;

  const mediaRef = kind === "audio" ? lesson?.audio_url : lesson?.pdf_url;
  if (!mediaRef || typeof classLevel !== "number" || !privateClasses.has(classLevel)) {
    return new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" },
    });
  }

  const targetUrl = mediaRef.startsWith("r2://") ? resolveR2Url(mediaRef) : mediaRef;

  const upstreamHeaders = new Headers();
  const range = request.headers.get("range");
  if (range) upstreamHeaders.set("range", range);

  const upstream = await fetch(targetUrl, { headers: upstreamHeaders });
  if (!upstream.ok && upstream.status !== 206) {
    return new Response("Media unavailable", { status: 502, headers: { "Cache-Control": "no-store" } });
  }

  const resHeaders = new Headers();
  const ct = upstream.headers.get("content-type");
  const cl = upstream.headers.get("content-length");
  const cr = upstream.headers.get("content-range");
  const ar = upstream.headers.get("accept-ranges");
  if (ct) resHeaders.set("content-type", ct);
  if (cl) resHeaders.set("content-length", cl);
  if (cr) resHeaders.set("content-range", cr);
  if (ar) resHeaders.set("accept-ranges", ar);
  resHeaders.set("Cache-Control", "private, no-store");
  resHeaders.set("X-Robots-Tag", "noindex, nofollow");

  return new Response(upstream.body, {
    status: upstream.status,
    headers: resHeaders,
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const url = new URL(request.url);

      if (request.method === "GET" && url.pathname === "/sitemap.xml") {
        return await handleSitemapRequest(request);
      }

      if (url.pathname.startsWith("/api/admin/")) {
        const { handleAdminUploadApi } = await import("./lib/admin-upload-api.server");
        return await handleAdminUploadApi(request);
      }

      if (request.method === "GET" && url.pathname.startsWith("/family/audio/")) {
        const lessonId = url.pathname.slice("/family/audio/".length).split("/")[0] || "";
        return await handleFamilyMediaProxy(request, lessonId, "audio");
      }

      if (request.method === "GET" && url.pathname.startsWith("/family/pdf/")) {
        const lessonId = url.pathname.slice("/family/pdf/".length).split("/")[0] || "";
        return await handleFamilyMediaProxy(request, lessonId, "pdf");
      }

      if (
        request.method === "GET" &&
        url.pathname.startsWith("/family/") &&
        url.pathname !== "/family/" &&
        !url.pathname.startsWith("/family/audio/") &&
        !url.pathname.startsWith("/family/pdf/")
      ) {
        const rawToken = url.pathname.slice("/family/".length).split("/")[0] || "";
        return await handleFamilyTokenExchange(request, rawToken);
      }

      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response);
      return maybeApplyEdgeCacheHeaders(request, normalized);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};

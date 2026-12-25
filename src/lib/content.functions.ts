import { createServerFn } from "@tanstack/react-start";
import { fetchCatalog, fetchChapterBySlug, fetchLeaderboard } from "./content.server";
import { fetchPublicCatalogStats } from "./catalog-stats.server";

export const getCatalog = createServerFn({ method: "GET" }).handler(async () => fetchCatalog());

export const getCatalogStats = createServerFn({ method: "GET" }).handler(async () =>
  fetchPublicCatalogStats(),
);

export const getCatalogVersion = createServerFn({ method: "GET" }).handler(async () => {
  const stats = await fetchPublicCatalogStats();
  if (!stats) return null;
  return {
    version: `${stats.liveChapters}:${stats.audioLectures}:${stats.publishedQuizzes}:${stats.totalPublishedLessons}`,
    liveChapters: stats.liveChapters,
    audioLectures: stats.audioLectures,
    publishedQuizzes: stats.publishedQuizzes,
    generatedAt: stats.generatedAt,
  };
});

export const getChapter = createServerFn({ method: "GET" })
  .inputValidator((data: { slug: string }) => data)
  .handler(async ({ data }) => fetchChapterBySlug(data.slug));

export const getLeaderboard = createServerFn({ method: "POST" })
  .validator((data?: { userId?: string | null }) => data)
  .handler(async ({ data }) => fetchLeaderboard(data?.userId ?? null));

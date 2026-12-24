import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { BookOpen, Headphones, FileText, Sparkles, ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { getFamilyCatalog, getFamilyChapter } from "@/lib/family.functions";
import { MarkdownRenderer, MathText } from "@/components/markdown-renderer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/family")({
  loader: () => getFamilyCatalog(),
  head: () => ({
    meta: [
      { title: "Study Room" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: FamilyPage,
});

function FamilyPage() {
  const catalog = Route.useLoaderData();
  const [chapterData, setChapterData] = useState<Awaited<ReturnType<typeof getFamilyChapter>> | null>(null);
  const [loadingSlug, setLoadingSlug] = useState<string | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});

  // Generic not-found state (never reveals private content exists)
  if (!catalog) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center space-y-3">
        <h1 className="text-5xl font-bold text-foreground">404</h1>
        <p className="text-sm text-muted-foreground">Page not found.</p>
      </div>
    );
  }

  const openChapter = async (slug: string) => {
    setLoadingSlug(slug);
    try {
      const data = await getFamilyChapter({ data: { slug } });
      setChapterData(data);
      setActiveLessonId(data?.lessons?.[0]?.id ?? null);
      setQuizAnswers({});
    } finally {
      setLoadingSlug(null);
    }
  };

  if (chapterData) {
    const activeLesson =
      chapterData.lessons.find((l: any) => l.id === activeLessonId) ?? chapterData.lessons[0] ?? null;

    return (
      <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full gap-1.5"
            onClick={() => setChapterData(null)}
          >
            <ArrowLeft className="size-4" /> Back to Chapters
          </Button>
          <Badge variant="secondary" className="text-xs">
            Family Study Room
          </Badge>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">
            Class {chapterData.chapter.subjects?.class_level} · {chapterData.chapter.subjects?.name}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground">
            {chapterData.chapter.title}
          </h1>
        </div>

        {chapterData.lessons.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {chapterData.lessons.map((l: any) => (
              <Button
                key={l.id}
                type="button"
                size="sm"
                variant={activeLesson?.id === l.id ? "default" : "outline"}
                className="rounded-full text-xs"
                onClick={() => setActiveLessonId(l.id)}
              >
                {l.title}
              </Button>
            ))}
          </div>
        )}

        {activeLesson ? (
          <div className="space-y-5">
            {activeLesson.audioProxyUrl && (
              <Card className="rounded-2xl p-4 sm:p-5 space-y-2 border-primary/25">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                  <Headphones className="size-4" /> Listen
                </div>
                <audio controls preload="metadata" src={activeLesson.audioProxyUrl} className="w-full" />
              </Card>
            )}

            {activeLesson.summary && (
              <Card className="rounded-2xl p-4 sm:p-6 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                  <FileText className="size-4" /> Revise Summary
                </div>
                <MarkdownRenderer content={activeLesson.summary} />
              </Card>
            )}
          </div>
        ) : (
          <Card className="rounded-2xl p-8 text-center text-sm text-muted-foreground">
            No lessons published in this chapter yet.
          </Card>
        )}

        {chapterData.tests.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
              <Sparkles className="size-4" /> Practice Quiz
            </h2>
            {chapterData.tests.map((test: any) => (
              <Card key={test.id} className="rounded-2xl p-4 sm:p-6 space-y-4">
                <h3 className="font-bold text-base text-foreground">{test.title}</h3>
                {(test.questions ?? []).map((q: any, qi: number) => {
                  const chosen = quizAnswers[q.id];
                  const answered = chosen !== undefined;
                  return (
                    <div key={q.id} className="space-y-2 border-t border-border/50 pt-3 first:border-t-0 first:pt-0">
                      <p className="text-sm font-semibold text-foreground">
                        {qi + 1}. <MathText content={q.prompt} />
                      </p>
                      <div className="space-y-1.5">
                        {(q.options ?? []).map((opt: string, oi: number) => {
                          const isCorrect = oi === q.correct_index;
                          const isChosen = chosen === oi;
                          return (
                            <button
                              key={oi}
                              type="button"
                              onClick={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                              className={`w-full text-left rounded-xl border px-3 py-2 text-sm flex items-center justify-between gap-2 cursor-pointer ${
                                answered && isCorrect
                                  ? "border-emerald-500 bg-emerald-500/10"
                                  : isChosen && !isCorrect
                                  ? "border-destructive bg-destructive/10"
                                  : "border-border hover:border-primary/40"
                              }`}
                            >
                              <span>
                                <MathText content={opt} />
                              </span>
                              {answered && isCorrect && <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />}
                              {answered && isChosen && !isCorrect && <XCircle className="size-4 text-destructive shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                      {answered && q.explanation && (
                        <p className="text-xs text-muted-foreground pt-1">
                          <MathText content={q.explanation} />
                        </p>
                      )}
                    </div>
                  );
                })}
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-12 space-y-8">
      <div className="space-y-1.5">
        <Badge variant="secondary" className="text-xs">
          Private Family Access
        </Badge>
        <h1 className="font-display text-3xl font-extrabold text-foreground">
          Study Room
        </h1>
        <p className="text-sm text-muted-foreground">
          No login required. Progress is not saved in this private session.
        </p>
      </div>

      {catalog.subjects.length === 0 ? (
        <Card className="rounded-2xl p-8 text-center text-sm text-muted-foreground">
          No chapters available yet.
        </Card>
      ) : (
        <div className="space-y-8">
          {catalog.subjects.map((sub: any) => (
            <div key={sub.id} className="space-y-3">
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <BookOpen className="size-4 text-primary" />
                Class {sub.class_level} · {sub.name}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {sub.chapters.map((ch: any) => (
                  <Card
                    key={ch.id}
                    className="rounded-2xl p-5 flex flex-col justify-between gap-4 border-border/80"
                  >
                    <div className="space-y-1.5">
                      <h3 className="font-bold text-foreground">{ch.title}</h3>
                      {ch.description && (
                        <p className="text-xs text-muted-foreground line-clamp-2">{ch.description}</p>
                      )}
                      <p className="text-[11px] text-muted-foreground font-medium">
                        {ch.lessonCount === 0
                          ? "Coming soon"
                          : `${ch.lessonCount} ${ch.lessonCount === 1 ? "Lesson" : "Lessons"}`}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="rounded-full"
                      disabled={ch.lessonCount === 0 || loadingSlug === ch.slug}
                      onClick={() => void openChapter(ch.slug)}
                    >
                      {loadingSlug === ch.slug ? "Opening…" : ch.lessonCount === 0 ? "Coming soon" : "Open Chapter"}
                    </Button>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

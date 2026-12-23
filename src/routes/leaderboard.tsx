import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BookOpen, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const Route = createFileRoute("/leaderboard")({
  head: () => ({
    meta: [
      { title: "Leaderboard — Easy Padhai" },
      { name: "robots", content: "noindex" },
      {
        name: "description",
        content: "The Easy Padhai student leaderboard is paused while we prepare verified student-only rankings.",
      },
    ],
  }),
  component: LeaderboardPausedPage,
});

function LeaderboardPausedPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-14 sm:py-20">
      <Card className="rounded-3xl border-border/80 bg-card p-6 sm:p-10 text-center space-y-5 shadow-sm">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <ShieldCheck className="size-7" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Leaderboard is paused for now
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-md mx-auto">
            We&apos;ve temporarily hidden the public leaderboard so it will only show verified student accounts (excluding teacher/test accounts), properly sorted with privacy-safe display names.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <Button asChild className="rounded-full font-bold gap-1.5">
            <Link to="/learn" search={{}}>
              <BookOpen className="size-4" /> Explore Chapters <ArrowRight className="size-4" />
            </Link>
          </Button>
          <Button asChild variant="outline" className="rounded-full font-semibold">
            <Link to="/">Back to Home</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}

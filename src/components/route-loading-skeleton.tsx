import { Skeleton } from "@/components/ui/skeleton";

export function RouteLoadingSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-12 space-y-6 animate-in fade-in duration-150"
      role="status"
      aria-live="polite"
      aria-label="Loading page content"
    >
      <div className="space-y-3 max-w-2xl">
        <Skeleton className="h-6 w-40 rounded-full" />
        <Skeleton className="h-10 sm:h-12 w-full max-w-xl rounded-2xl" />
        <Skeleton className="h-4 w-full max-w-lg rounded-xl" />
        <Skeleton className="h-4 w-3/4 max-w-md rounded-xl" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 pt-2">
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-3xl border border-border/60 bg-card p-5 space-y-3">
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-6 w-3/4 rounded-xl" />
            <Skeleton className="h-4 w-full rounded-lg" />
            <Skeleton className="h-4 w-5/6 rounded-lg" />
            <Skeleton className="h-9 w-full rounded-full mt-2" />
          </div>
        ))}
      </div>
    </div>
  );
}

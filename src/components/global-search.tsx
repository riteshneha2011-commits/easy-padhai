import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { BookOpen, Headphones, Search, X } from "lucide-react";
import { getCatalog } from "@/lib/content.functions";
import { cn } from "@/lib/utils";

type SearchHit = {
  key: string;
  kind: "chapter" | "lesson";
  title: string;
  subtitle: string;
  slug: string;
  lessonId?: string;
  classLevel: number;
  subjectId: string;
  subjectName: string;
};

export function GlobalSearch({ className }: { className?: string }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);

  const { data: catalogSubjects, isLoading, isFetching } = useQuery({
    queryKey: ["catalog"],
    queryFn: () => getCatalog(),
    staleTime: 60_000,
  });
  const isCatalogLoading = isLoading || (!catalogSubjects && isFetching);

  // Strictly Class 9–12 only (public catalog)
  const results = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q || !catalogSubjects) return [];

    const chapterHits: SearchHit[] = [];
    const lessonHits: SearchHit[] = [];

    for (const sub of catalogSubjects) {
      if (sub.class_level < 9 || sub.class_level > 12) continue;
      for (const chap of sub.chapters ?? []) {
        const chapLabel = `Class ${sub.class_level} · ${sub.name}`;
        if (
          chap.title.toLowerCase().includes(q) ||
          chap.slug.toLowerCase().includes(q)
        ) {
          chapterHits.push({
            key: `ch:${chap.id}`,
            kind: "chapter",
            title: chap.title,
            subtitle: `${chap.title} — ${chapLabel}`,
            slug: chap.slug,
            classLevel: sub.class_level,
            subjectId: sub.id,
            subjectName: sub.name,
          });
        }
        if (lessonHits.length < 8) {
          for (const lesson of chap.lessons ?? []) {
            if (lesson.title.toLowerCase().includes(q)) {
              lessonHits.push({
                key: `ls:${lesson.id}`,
                kind: "lesson",
                title: lesson.title,
                subtitle: `${chap.title} · ${chapLabel}`,
                slug: chap.slug,
                lessonId: lesson.id,
                classLevel: sub.class_level,
                subjectId: sub.id,
                subjectName: sub.name,
              });
              if (lessonHits.length >= 8) break;
            }
          }
        }
      }
    }

    return [...chapterHits.slice(0, 10), ...lessonHits.slice(0, 6)];
  }, [query, catalogSubjects]);

  useEffect(() => {
    if (!open && !mobileOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, mobileOpen]);

  useEffect(() => {
    if (mobileOpen) {
      setTimeout(() => mobileInputRef.current?.focus(), 40);
    }
  }, [mobileOpen]);

  const handleSelect = (hit: SearchHit) => {
    // Sync active class & subject storage so header pill and /learn reflect chosen item
    try {
      localStorage.setItem("easy-padhai-active-class", String(hit.classLevel));
      localStorage.setItem(`easypadhai_active_subject_${hit.classLevel}`, hit.subjectId);
      window.dispatchEvent(new Event("easy-padhai-class-changed"));
    } catch {}
    setOpen(false);
    setMobileOpen(false);
    setQuery("");
    void navigate({
      to: "/learn/$slug",
      params: { slug: hit.slug },
      search: hit.lessonId ? ({ lesson: hit.lessonId } as any) : ({} as any),
    });
  };

  const renderResultsList = () => {
    if (!query.trim()) {
      return (
        <p className="px-3 py-4 text-center text-xs text-muted-foreground">
          Search chapters or lectures across Class 9–12 (e.g. &ldquo;Integrals&rdquo;, &ldquo;Electricity&rdquo;).
        </p>
      );
    }
    if (isCatalogLoading || !catalogSubjects) {
      return (
        <p className="px-3 py-4 text-center text-xs text-muted-foreground animate-pulse">
          Searching…
        </p>
      );
    }
    if (results.length === 0) {
      return (
        <p className="px-3 py-4 text-center text-xs text-muted-foreground">
          No chapters or lectures found for &ldquo;{query.trim()}&rdquo; in Class 9–12.
        </p>
      );
    }
    return (
      <div className="max-h-80 overflow-y-auto divide-y divide-border/50">
        {results.map((hit) => (
          <button
            key={hit.key}
            type="button"
            onClick={() => handleSelect(hit)}
            className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-secondary/80 transition-colors min-h-[44px]"
          >
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              {hit.kind === "chapter" ? (
                <BookOpen className="size-3.5" />
              ) : (
                <Headphones className="size-3.5" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-bold text-foreground">
                {hit.title}
                {hit.kind === "chapter" && (
                  <span className="font-semibold text-muted-foreground">
                    {" "}
                    — Class {hit.classLevel} · {hit.subjectName}
                  </span>
                )}
              </span>
              <span className="block truncate text-[11px] text-muted-foreground">
                {hit.kind === "lesson"
                  ? `Lesson · ${hit.subtitle}`
                  : `Chapter · Class ${hit.classLevel} · ${hit.subjectName}`}
              </span>
            </span>
          </button>
        ))}
      </div>
    );
  };

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      {/* Desktop compact search input */}
      <div className="hidden md:flex items-center relative w-44 xl:w-56">
        <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Search Class 9–12…"
          aria-label="Search chapters across Class 9 to 12"
          className="h-8.5 w-full rounded-full border border-border/80 bg-secondary/60 pl-8 pr-7 text-xs font-medium text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:bg-background focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-2 flex size-5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        )}
      </div>

      {/* Desktop dropdown results */}
      {open && (
        <div className="hidden md:block absolute right-0 top-10 z-50 w-80 sm:w-96 rounded-2xl border border-border/80 bg-popover shadow-2xl overflow-hidden">
          {renderResultsList()}
        </div>
      )}

      {/* Mobile search icon trigger (>= 44px tap area via padding) */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label="Search chapters across Class 9 to 12"
        title="Search"
        className="md:hidden grid size-9 min-h-[36px] min-w-[36px] place-items-center rounded-full border border-border/80 bg-secondary/60 text-foreground hover:bg-secondary hover:text-primary transition-colors shrink-0 touch-manipulation"
      >
        <Search className="size-4" />
      </button>

      {/* Mobile expandable full-width search overlay (portaled above header stacking context) */}
      {mobileOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="md:hidden fixed inset-0 z-[100] flex flex-col bg-background/98 backdrop-blur-xl">
            <div className="flex items-center gap-2 border-b border-border/80 px-3 py-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <input
                  ref={mobileInputRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search Class 9–12 chapters…"
                  aria-label="Search chapters across Class 9 to 12"
                  className="h-11 w-full rounded-full border border-border bg-card pl-10 pr-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 grid size-7 place-items-center rounded-full text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="h-11 px-3 rounded-full text-sm font-semibold text-muted-foreground hover:text-foreground shrink-0"
              >
                Cancel
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-1">{renderResultsList()}</div>
          </div>,
          document.body,
        )}
    </div>
  );
}

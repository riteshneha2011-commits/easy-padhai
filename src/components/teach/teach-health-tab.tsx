import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  Globe,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  getDataHealthReport,
  getFamilyAccessStatus,
  rotateFamilyAccessLink,
  revokeFamilyAccessLink,
  updateClassVisibility,
} from "@/lib/admin.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function TeachHealthTab({
  isAdmin,
  availableClassLevels,
}: {
  isAdmin: boolean;
  availableClassLevels: number[];
}) {
  const qc = useQueryClient();
  const fetchHealth = useServerFn(getDataHealthReport);
  const fetchFamily = useServerFn(getFamilyAccessStatus);
  const rotateLink = useServerFn(rotateFamilyAccessLink);
  const revokeLink = useServerFn(revokeFamilyAccessLink);
  const setVisibility = useServerFn(updateClassVisibility);

  const [freshTokenUrl, setFreshTokenUrl] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const healthQuery = useQuery({
    queryKey: ["admin-data-health"],
    queryFn: () => fetchHealth(),
    staleTime: 0,
  });

  const familyQuery = useQuery({
    queryKey: ["admin-family-access"],
    queryFn: () => fetchFamily(),
    enabled: isAdmin,
    staleTime: 0,
  });

  const handleRotate = async () => {
    setWorking(true);
    try {
      const res = await rotateLink();
      const url = `${window.location.origin}/family/${res.token}`;
      setFreshTokenUrl(url);
      await familyQuery.refetch();
      toast.success("New private family link generated. Copy it now — old links are invalidated.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not generate link");
    } finally {
      setWorking(false);
    }
  };

  const handleRevoke = async () => {
    setWorking(true);
    try {
      await revokeLink();
      setFreshTokenUrl(null);
      await familyQuery.refetch();
      toast.success("Family link revoked. All existing private sessions are invalidated.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not revoke link");
    } finally {
      setWorking(false);
    }
  };

  const handleToggleVisibility = async (classLevel: number, next: "public" | "private") => {
    setWorking(true);
    try {
      await setVisibility({ data: { classLevel, visibility: next } });
      await Promise.all([
        familyQuery.refetch(),
        healthQuery.refetch(),
        qc.invalidateQueries({ queryKey: ["catalog"] }),
        qc.invalidateQueries({ queryKey: ["catalog-stats"] }),
      ]);
      toast.success(`Class ${classLevel} is now ${next}.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update visibility");
    } finally {
      setWorking(false);
    }
  };

  const report = healthQuery.data;
  const family = familyQuery.data;
  const privateSet = new Set(family?.privateClasses ?? report?.privateTotals.classes ?? [5]);

  return (
    <div className="space-y-6">
      {/* 1. Public vs Private Totals */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="rounded-3xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Globe className="size-4 text-primary" /> Public Catalogue (Class 9–12)
            </CardTitle>
            <CardDescription className="text-xs">
              Synced automatically with homepage, curriculum, search, and sitemap.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {report ? (
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl bg-secondary/50 p-3">
                  <p className="text-2xl font-extrabold text-foreground">{report.publicTotals.liveChapters}</p>
                  <p className="text-[11px] text-muted-foreground">Live Chapters</p>
                </div>
                <div className="rounded-2xl bg-secondary/50 p-3">
                  <p className="text-2xl font-extrabold text-foreground">{report.publicTotals.audioLectures}</p>
                  <p className="text-[11px] text-muted-foreground">Audio Lectures</p>
                </div>
                <div className="rounded-2xl bg-secondary/50 p-3">
                  <p className="text-2xl font-extrabold text-foreground">{report.publicTotals.publishedQuizzes}</p>
                  <p className="text-[11px] text-muted-foreground">Published Quizzes</p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Loading live totals…</p>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-3xl border-amber-500/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Lock className="size-4 text-amber-600" /> Private / Family Content
            </CardTitle>
            <CardDescription className="text-xs">
              Hidden from public website, search, sitemap, and counts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {report ? (
              <div className="space-y-2 text-xs">
                <p className="font-semibold text-foreground">
                  Private classes:{" "}
                  {report.privateTotals.classes.length > 0
                    ? report.privateTotals.classes.map((c) => `Class ${c}`).join(", ")
                    : "None"}
                </p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-amber-500/10 p-2">
                    <p className="font-bold text-base">{report.privateTotals.chapters}</p>
                    <p className="text-[10px] text-muted-foreground">Chapters</p>
                  </div>
                  <div className="rounded-xl bg-amber-500/10 p-2">
                    <p className="font-bold text-base">{report.privateTotals.lessons}</p>
                    <p className="text-[10px] text-muted-foreground">Lessons</p>
                  </div>
                  <div className="rounded-xl bg-amber-500/10 p-2">
                    <p className="font-bold text-base">{report.privateTotals.quizzes}</p>
                    <p className="text-[10px] text-muted-foreground">Quizzes</p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Loading…</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 2. Family Access Link & Class Visibility (Admin only) */}
      {isAdmin && (
        <Card className="rounded-3xl">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <KeyRound className="size-4 text-primary" /> Private Family Access Link (No Login)
            </CardTitle>
            <CardDescription className="text-xs">
              Tokens are stored as SHA-256 hashes only. Generating or rotating invalidates all previous links and cookies immediately.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant={family?.hasActiveLink ? "default" : "secondary"}>
                {family?.hasActiveLink ? "Active link configured" : "No active link"}
              </Badge>
              {family?.tokenExpiresAt && family.hasActiveLink && (
                <span className="text-muted-foreground">
                  Expires: {new Date(family.tokenExpiresAt).toLocaleDateString()}
                </span>
              )}
              {family?.revokedAt && !family.hasActiveLink && (
                <span className="text-muted-foreground">
                  Revoked: {new Date(family.revokedAt).toLocaleString()}
                </span>
              )}
            </div>

            {freshTokenUrl && (
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <code className="text-xs break-all font-mono text-foreground">{freshTokenUrl}</code>
                <Button
                  type="button"
                  size="sm"
                  className="rounded-full shrink-0 gap-1"
                  onClick={() => {
                    void navigator.clipboard.writeText(freshTokenUrl);
                    toast.success("Copied private link!");
                  }}
                >
                  <Copy className="size-3.5" /> Copy
                </Button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                className="rounded-full gap-1.5"
                disabled={working}
                onClick={() => void handleRotate()}
              >
                <RefreshCw className="size-3.5" />
                {family?.hasActiveLink ? "Rotate Link" : "Generate Family Link"}
              </Button>
              {family?.hasActiveLink && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  className="rounded-full gap-1.5"
                  disabled={working}
                  onClick={() => void handleRevoke()}
                >
                  <Trash2 className="size-3.5" /> Revoke Link
                </Button>
              )}
            </div>

            <div className="border-t border-border/60 pt-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Class Visibility
              </p>
              <div className="flex flex-wrap gap-2">
                {availableClassLevels.map((cls) => {
                  const isPrivate = privateSet.has(cls);
                  return (
                    <Button
                      key={cls}
                      type="button"
                      size="sm"
                      variant={isPrivate ? "outline" : "secondary"}
                      disabled={working}
                      className="rounded-full text-xs gap-1.5"
                      onClick={() => void handleToggleVisibility(cls, isPrivate ? "public" : "private")}
                    >
                      {isPrivate ? <Lock className="size-3 text-amber-600" /> : <Globe className="size-3 text-primary" />}
                      Class {cls}: {isPrivate ? "Private" : "Public"}
                    </Button>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 3. Data Health Check */}
      <Card className="rounded-3xl">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Activity className="size-4 text-primary" /> Data Health Check
            </CardTitle>
            <CardDescription className="text-xs">
              Read-only audit of empty chapters, missing media/summaries/quizzes, orphan tests, and duplicate order indexes.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-full gap-1"
            onClick={() => void healthQuery.refetch()}
          >
            <RefreshCw className="size-3.5" /> Re-check
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {report?.statsMismatch && (
            <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
              <ShieldAlert className="size-4 shrink-0" />
              <span>{report.statsMismatch}</span>
            </div>
          )}

          {!report ? (
            <p className="text-xs text-muted-foreground">Running health check…</p>
          ) : report.issues.length === 0 ? (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>All clear — no data-health issues detected.</span>
            </div>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {report.issues.map((issue, idx) => (
                <div
                  key={`${issue.targetId}-${idx}`}
                  className="rounded-xl border border-border/70 bg-secondary/20 px-3 py-2 text-xs flex items-start gap-2"
                >
                  <AlertTriangle
                    className={`size-3.5 shrink-0 mt-0.5 ${
                      issue.severity === "warning" ? "text-amber-500" : "text-muted-foreground"
                    }`}
                  />
                  <span className="text-foreground">{issue.message}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

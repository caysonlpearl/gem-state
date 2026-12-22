import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  getFacebookGroupImportExclusions,
  setFacebookImportSourceArchived,
  type FbImportItemInput,
} from "@/lib/fb-import.functions";
import {
  supportsImportRunStatus,
  type ImportRunStatus,
  type PendingImportReport,
} from "@/lib/import-extension-status";
import { UNREADABLE_REASON_LABELS } from "@/lib/fb-import-queue";
import { sanitizeStagingFailures, STAGING_FAILURE_LABELS } from "@/lib/import-refresh";
import { useImportStage } from "@/lib/use-import-stage";

const groups = [
  ["197750413694400", "Burley, Rupert, Paul and Heyburn"],
  ["411251512316609", "Pocatello and Eastern Idaho"],
  ["159795574202176", "Twin Falls, Jerome, Filer and Kimberly"],
];
const noPendingReports: PendingImportReport[] = [];

type GroupImportStatus = {
  enabled: boolean;
  due: boolean;
  run: ImportRunStatus | null;
  pending: PendingImportReport[];
  priorBatches?: number;
  last: {
    requestId: string;
    phase: "running" | "completed" | "partial" | "failed" | "interrupted";
    startedAt: number;
    targetPerGroup?: number;
    groups: {
      groupId: string;
      complete: boolean;
      issue: string | null;
      postCount?: number;
      unverifiedDates?: number;
      listingCount?: number;
    }[];
    found?: number;
    unread?: number;
    retryListings?: { id: string; reason?: string }[];
    unmatched?: number;
    withoutSeller?: number;
    unavailable?: number;
    vehicles?: number;
    otherPosts?: number;
    skipped?: number;
    staged: number;
    updated: number;
    message?: string;
  } | null;
};

type GroupReport = { sourceProfileUrl: string; sellerName?: string; results: FbImportItemInput[] };
type GroupSaveFailure = { sourceUrl: string; title: string; reason: string };

const groupIssues: Record<string, string> = {
  date_unverified: "Facebook did not show dates for some sale posts",
  access: "Could not open the group feed",
  feed_incomplete: "Could not confirm the full 24-hour window",
  feed_short: "Facebook stopped loading posts before 50 listings were selected",
  feed_sort_unconfirmed: "Could not confirm the group was sorted by newest post",
  verification: "Check your Facebook login or verification",
  marketplace_ineligible: "Facebook Pages can’t use Marketplace",
  rate_limited: "Facebook paused access",
};

function groupImportRequest<T>(command: string, fields: object = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const token = crypto.randomUUID();
    const origin = window.location.origin;
    function finish() {
      window.clearTimeout(timer);
      window.removeEventListener("message", receive);
    }
    function receive(event: MessageEvent) {
      if (
        event.source !== window ||
        event.origin !== origin ||
        event.data?.type !== "gemlist-ext-group-result" ||
        event.data.token !== token
      )
        return;
      finish();
      if (event.data.error) reject(new Error(event.data.error));
      else resolve(event.data);
    }
    const timer = window.setTimeout(() => {
      finish();
      reject(new Error("Chrome did not respond to the group importer."));
    }, 6000);
    window.addEventListener("message", receive);
    window.postMessage({ ...fields, type: "gemlist-ext-group-import", command, token }, origin);
  });
}

export function FacebookGroupImport({ extensionVersion }: { extensionVersion?: string }) {
  const connected = Boolean(extensionVersion && supportsImportRunStatus(extensionVersion, 26));
  const queryClient = useQueryClient();
  const fetchExclusions = useServerFn(getFacebookGroupImportExclusions);
  const archive = useServerFn(setFacebookImportSourceArchived);
  const stage = useImportStage();
  const [optOutProfile, setOptOutProfile] = useState("");
  const triedSave = useRef<string | null>(null);
  const triedDaily = useRef<string | null>(null);
  const refreshStatus = () => queryClient.invalidateQueries({ queryKey: ["group-import-status"] });
  const statusQuery = useQuery({
    queryKey: ["group-import-status"],
    queryFn: () => groupImportRequest<GroupImportStatus>("status"),
    enabled: connected,
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    retry: false,
  });
  const status = statusQuery.data;
  const last = status?.last;
  const reachedTarget =
    last?.groups.length === groups.length &&
    last.groups.every(
      (group) => group.complete && (group.listingCount ?? 0) >= (last.targetPerGroup ?? 50),
    );
  const unread = (last?.retryListings ?? []).filter(({ id }) => /^\d+$/.test(id));
  const pending = status?.pending ?? noPendingReports;
  const start = useMutation({
    mutationFn: async (daily: boolean) => {
      const exclusions = (await fetchExclusions()).map((url) => url.split("/").at(-2));
      await groupImportRequest("start", { daily, exclusions, requestId: crypto.randomUUID() });
    },
    onSuccess: refreshStatus,
    onError: (error) => toast.error(error.message),
  });
  const schedule = useMutation({
    mutationFn: async (enabled: boolean) => {
      await fetchExclusions(); // Require the signed-in admin before configuring the worker.
      await groupImportRequest("schedule", { enabled });
    },
    onSuccess: refreshStatus,
    onError: (error) => toast.error(error.message),
  });
  const block = useMutation({
    mutationFn: (archived: boolean) => {
      const profile = optOutProfile.trim();
      if (
        !/^https:\/\/(?:www\.|m\.)?facebook\.com\/marketplace\/profile\/\d+\/?(?:[?#].*)?$/.test(
          profile,
        )
      )
        throw new Error("Enter the seller’s Facebook Marketplace profile link.");
      return archive({ data: { profile, archived } });
    },
    onSuccess: async (_, archived) => {
      setOptOutProfile("");
      await queryClient.invalidateQueries({ queryKey: ["fb-import-profiles"] });
      await queryClient.invalidateQueries({ queryKey: ["fb-import-items"] });
      toast.success(
        archived ? "Seller blocked from future imports." : "Seller import block removed.",
      );
    },
    onError: (error) => toast.error(error.message),
  });
  const save = useMutation({
    mutationFn: async (entries: PendingImportReport[]) =>
      await navigator.locks.request("bluebird-save-group-import", async () => {
        const exclusions = new Set(await fetchExclusions());
        const failures: GroupSaveFailure[] = [];
        for (const entry of entries) {
          const { report } = await groupImportRequest<{ report: GroupReport | null }>(
            "report",
            entry,
          );
          if (!report) continue;
          const blocked = exclusions.has(report.sourceProfileUrl);
          let staged = 0;
          let updated = 0;
          const failureCountBefore = failures.length;
          let batchId: string | undefined;
          if (!blocked) {
            for (let start = 0; start < report.results.length; start += 50) {
              try {
                const items = report.results.slice(start, start + 50);
                const result = await stage({
                  data: {
                    sourceProfileUrl: report.sourceProfileUrl,
                    sellerName: report.sellerName,
                    mode: "refresh",
                    authorized: true,
                    items,
                    batchId,
                  },
                });
                batchId = result.batchId;
                staged += result.staged;
                updated += result.updated;
                const reasons = sanitizeStagingFailures(result.failures, items.length);
                for (const { rowIndex, reason } of reasons) {
                  const { sourceUrl, title } = items[rowIndex];
                  failures.push({ sourceUrl, title, reason });
                }
                if (result.failed > reasons.length) {
                  failures.push({
                    sourceUrl: report.sourceProfileUrl,
                    title: report.sellerName || "Seller report",
                    reason: "staging_write_failed",
                  });
                }
              } catch {
                failures.push({
                  sourceUrl: report.sourceProfileUrl,
                  title: report.sellerName || "Seller report",
                  reason: "request_interrupted",
                });
              }
            }
          }
          if (failures.length === failureCountBefore)
            await groupImportRequest("saved", {
              ...entry,
              staged,
              updated,
              skipped: blocked ? report.results.length : 0,
            });
        }
        return failures;
      }),
    onSettled: async () => {
      await refreshStatus();
      await queryClient.invalidateQueries({ queryKey: ["fb-import-profiles"] });
      await queryClient.invalidateQueries({ queryKey: ["fb-import-items"] });
    },
    onSuccess: (failures) => {
      if (failures.length)
        toast.error("Some group results could not be saved. See the details below.");
    },
    onError: (error) => toast.error(error.message),
  });

  useEffect(() => {
    if (!connected || !status || status.run) return;
    const saveKey = [...new Set(pending.map((entry) => entry.requestId))].join("|");
    if (saveKey && triedSave.current !== saveKey) {
      triedSave.current = saveKey;
      save.mutate(pending);
    } else if (status.due && !pending.length) {
      const key = last?.requestId ?? "first";
      if (triedDaily.current !== key) {
        triedDaily.current = key;
        start.mutate(true);
      }
    }
  }, [connected, last?.requestId, pending, save, start, status]);

  return (
    <section className="space-y-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold">Facebook group imports</h2>
      <ul className="space-y-1 text-xs">
        {groups.map(([id, name]) => {
          const result = last?.groups.find((group) => group.groupId === id);
          return (
            <li key={id}>
              <a
                className="underline underline-offset-2"
                href={`https://www.facebook.com/groups/${id}/`}
                target="_blank"
                rel="noreferrer"
              >
                {name}
              </a>
              {result && (
                <span className="text-muted-foreground">
                  {" · "}
                  {result.listingCount != null
                    ? `${result.listingCount} of ${last?.targetPerGroup ?? 50} selected`
                    : result.complete
                      ? `${result.postCount ?? 0} recent posts checked`
                      : null}
                  {!result.complete && (
                    <>
                      {result.listingCount != null && " · "}
                      {groupIssues[result.issue ?? ""] ?? "Scan incomplete"}
                    </>
                  )}
                  {!result.complete &&
                    Boolean(result.postCount) &&
                    ` · ${result.postCount} recent posts checked`}
                  {!!result.unverifiedDates && ` (${result.unverifiedDates})`}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        Scans select the newest 50 Marketplace listings per group, skipping vehicles. Listings go to
        Pending review and join the normal seller refresh once published.
      </p>
      {!connected ? (
        <p className="text-xs text-muted-foreground">
          Connect Bluebird Listing Import 1.5.26 or newer to scan these groups.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="sm"
              variant="outline"
              disabled={!status || Boolean(status.run) || start.isPending || save.isPending}
              onClick={() => start.mutate(false)}
            >
              Scan groups now
            </Button>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={status?.enabled ?? false}
                disabled={!status || schedule.isPending}
                onChange={(event) => schedule.mutate(event.target.checked)}
              />
              Scan daily after 8 a.m. Mountain time
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            Daily scans run when this Chrome profile is open and signed in to Bluebird and Facebook.
          </p>
          {statusQuery.isError && (
            <p className="text-xs" role="status">
              {statusQuery.error.message}
            </p>
          )}
          {status?.run?.label === "Facebook group scan" && (
            <p className="text-xs" role="status">
              {status.run.message}
              {status.run.done != null && status.run.total != null
                ? ` ${status.run.done}/${status.run.total}`
                : ""}
            </p>
          )}
          {last && last.phase !== "running" && (
            <p className="text-xs" role="status">
              {last.message ??
                (reachedTarget
                  ? "All three groups reached the target."
                  : last.phase === "completed"
                    ? "Scan finished."
                    : "Scan incomplete.")}{" "}
              {last.found != null &&
                `${last.found} Marketplace links ${last.targetPerGroup ? "checked" : "found"} · `}
              {last.staged} new · {last.updated} updates queued
              {Boolean(last.unread) && ` · ${last.unread} unread`}
              {Boolean((last.unmatched ?? 0) + (last.withoutSeller ?? 0)) &&
                ` · ${(last.unmatched ?? 0) + (last.withoutSeller ?? 0)} seller unverified`}
              {Boolean(last.vehicles) && ` · ${last.vehicles} vehicles skipped`}
              {Boolean(last.unavailable) && ` · ${last.unavailable} unavailable`}
              {Boolean(last.otherPosts) && ` · ${last.otherPosts} posts without Marketplace links`}
            </p>
          )}
          {last && last.phase !== "running" && unread.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer font-medium">
                Listings that couldn’t be read
              </summary>
              <ul className="mt-1 space-y-1">
                {unread.map(({ id, reason }) => (
                  <li key={id}>
                    <a
                      className="underline underline-offset-2"
                      href={`https://www.facebook.com/marketplace/item/${id}/`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Facebook listing {id}
                    </a>
                    {" · "}
                    {reason && Object.hasOwn(UNREADABLE_REASON_LABELS, reason)
                      ? UNREADABLE_REASON_LABELS[reason]
                      : "Reason unavailable"}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {Boolean(status?.priorBatches) && (
            <p className="text-xs text-muted-foreground">
              Some earlier results are saved in Chrome. A new scan checks them with the vehicle
              filter.
            </p>
          )}
          {!!pending.length && !!save.data?.length && (
            <details className="text-xs">
              <summary className="cursor-pointer font-medium">
                Listings that couldn’t be saved
              </summary>
              <ul className="mt-1 space-y-1">
                {save.data.map(({ sourceUrl, title, reason }, index) => (
                  <li key={`${sourceUrl}-${index}`}>
                    {/^https:\/\/www\.facebook\.com\/marketplace\/(?:item|profile)\/\d+\/$/.test(
                      sourceUrl,
                    ) ? (
                      <a
                        className="underline underline-offset-2"
                        href={sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {title}
                      </a>
                    ) : (
                      title
                    )}
                    {" · "}
                    {STAGING_FAILURE_LABELS[reason]}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {!!pending.length && (
            <Button
              size="sm"
              variant="outline"
              disabled={save.isPending || Boolean(status?.run)}
              onClick={() => save.mutate(pending)}
            >
              {save.isPending ? "Saving group results…" : "Save group scan results"}
            </Button>
          )}
        </>
      )}
      <details className="text-xs">
        <summary className="cursor-pointer font-medium">Seller opt-outs</summary>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="grid min-w-52 flex-1 gap-1">
            Facebook Marketplace profile URL
            <input
              value={optOutProfile}
              onChange={(event) => setOptOutProfile(event.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2"
            />
          </label>
          <Button
            size="sm"
            variant="outline"
            disabled={!optOutProfile || block.isPending}
            onClick={() => block.mutate(true)}
          >
            Block imports
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!optOutProfile || block.isPending}
            onClick={() => block.mutate(false)}
          >
            Remove block
          </Button>
        </div>
      </details>
    </section>
  );
}

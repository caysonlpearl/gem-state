import {
  watchImportRun,
  requestImportReport,
  requestSellerImportScan,
  supportsImportRunStatus,
  type ImportJournal,
  type ImportRunStatus,
} from "@/lib/import-extension-status";
import {
  connectImportExtension,
  type ImportExtensionConnection,
} from "@/lib/import-extension-connection";
import { useImportStage } from "@/lib/use-import-stage";
import { getManagedImportSellers, keepBluebirdImportVersion } from "@/lib/seller-claims.functions";
import { PhotoStorageStatus } from "@/components/admin/PhotoStorageStatus";
import { FacebookGroupImport } from "@/components/admin/FacebookGroupImport";
import { PhotoMigrationRunner } from "@/components/admin/PhotoMigrationRunner";
import { PhotoSourceCleanupCheck } from "@/components/admin/PhotoSourceCleanupCheck";
import { PhotoSourceRemoval } from "@/components/admin/PhotoSourceRemoval";
import {
  ManagedSellerOperations,
  SellerClaimControls,
  ClaimLinkResult,
} from "@/components/seller/ManagedSellerOperations";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createFileRoute, useLocation } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CaretDown } from "@phosphor-icons/react";

import { dollarsToCents, formatClassifiedPrice } from "@/lib/classifieds-display";
import { importedSubcategory, importSubcategoryField } from "@/lib/import-subcategories";
import { fieldsForClassifiedItem } from "@/config/classified-item-fields";
import { classifiedCategories } from "@/config/classifieds";
import { findIdahoPlace } from "@/config/idaho-places";
import { IdahoCityPicker } from "@/components/classifieds/IdahoCityPicker";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  discardAllFacebookImportItems,
  setFacebookImportItemsCategory,
  setFacebookImportItemsCity,
  discardFacebookImportItem,
  getFacebookImportItems,
  getHeldFacebookPhotoTargets,
  getFacebookImportProfiles,
  setFacebookImportSourceArchived,
  getFacebookRefreshTargets,
  publishFacebookImportItems,
  updateFacebookImportItem,
  type FbImportItem,
  type FbImportItemInput,
  type FbRefreshTarget,
} from "@/lib/fb-import.functions";
import bookmarkletSource from "../../../tools/facebook-import-bookmarklet.js?raw";
import { sellerShareUrl } from "@/lib/seller-share";
import {
  UNREADABLE_REASON_LABELS,
  describeAction,
  groupQueueBySeller,
  groupUnreadable,
  planQueueApproval,
  publishBlocker,
  queueProfileKey,
  selectedProfiles,
  sourceSiteName,
  type UnreadableDiagnostic,
} from "@/lib/fb-import-queue";

const bookmarkletHref = `javascript:${encodeURIComponent(bookmarkletSource)}`;

/** Rows per refresh staging request; matches the server per-request limit. */
const REFRESH_STAGE_CHUNK = 50;

export const Route = createFileRoute("/_authenticated/admin/fb-import")({
  head: () => ({
    meta: [
      { title: "Seller listing import · Bluebird Marketplace" },
      {
        name: "description",
        content: "Import and refresh listings from authorized sellers on Bluebird.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Seller listing import · Bluebird Marketplace" },
      {
        property: "og:description",
        content: "Review authorized seller-profile discoveries and listing updates on Bluebird.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ImportOrStoragePage,
});

function ImportOrStoragePage() {
  const search = useLocation({ select: (location) => location.searchStr });
  // Checking storage must not download the import queue's photo previews,
  // especially while the source provider is near its transfer allowance.
  if (new URLSearchParams(search).get("storage") === "check")
    return (
      <main className="mx-auto max-w-[720px] space-y-5 px-4 py-10 sm:px-6">
        <h1 className="text-[22px] font-semibold">Photo storage</h1>
        <PhotoStorageStatus />
        <PhotoSourceCleanupCheck />
        <PhotoSourceRemoval />
        <PhotoMigrationRunner />
      </main>
    );
  if (new URLSearchParams(search).get("restore") === "photos") return <RestoreImportPhotos />;
  return <FbImportPage />;
}

type RecoveredPhotoListing = FbImportItemInput & { sourceProfileUrl: string };

function scanHeldFacebookPhotos(targets: FbRefreshTarget[], progress: (message: string) => void) {
  return new Promise<{ results: FbImportItemInput[]; unreadable: number }>((resolve, reject) => {
    const requestId = crypto.randomUUID();
    let timer: number;
    function stop() {
      window.clearTimeout(timer);
      window.removeEventListener("message", receive);
    }
    function awaitActivity(timeout: number) {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        stop();
        reject(
          new Error("The importer stopped reporting progress. Check its status before retrying."),
        );
      }, timeout);
    }
    function receive(event: MessageEvent) {
      if (
        event.source !== window ||
        event.origin !== window.location.origin ||
        event.data?.requestId !== requestId
      )
        return;
      const { type, results, unreadable, done, total, message, error } = event.data;
      if (type === "gemlist-fb-refresh-progress" || type === "gemlist-fb-refresh-started") {
        awaitActivity(90000);
        if (message || typeof done === "number") progress(message || `Checked ${done} of ${total}`);
      } else if (type === "gemlist-fb-refresh-result") {
        stop();
        if (error) reject(new Error(error));
        else if (!Array.isArray(results))
          reject(new Error("The importer did not return a scan result."));
        else resolve({ results, unreadable });
      }
    }
    window.addEventListener("message", receive);
    awaitActivity(15000);
    window.postMessage(
      { type: "gemlist-ext-refresh", requestId, targets, restorePhotos: true },
      window.location.origin,
    );
  });
}

function RestoreImportPhotos() {
  const fetchTargets = useServerFn(getHeldFacebookPhotoTargets);
  const stage = useImportStage();
  const [payload, setPayload] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState<string[]>([]);
  const [progress, setProgress] = useState("");
  const [candidates, setCandidates] = useState<RecoveredPhotoListing[]>([]);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const scan = useMutation({
    mutationFn: async () => {
      const targets = await fetchTargets();
      if (!targets.length) {
        setProgress("No listings are on a Facebook photo hold.");
        return;
      }
      setProgress(`Checking ${targets.length} original Facebook listings…`);
      const { results } = await scanHeldFacebookPhotos(targets, setProgress);
      const sources = new Map(targets.map((entry) => [entry.sourceUrl, entry]));
      const recovered = results.flatMap((row) => {
        const source = sources.get(row.sourceUrl);
        if (
          !source ||
          row.unavailable ||
          !row.photoUrls?.length ||
          row.title?.trim().slice(0, 120) !== source.title
        )
          return [];
        return [{ ...row, title: source.title, sourceProfileUrl: source.sourceProfileUrl }];
      });
      setCandidates(recovered);
      setChecked({});
      const unavailable = results.filter((row) => row.unavailable).length;
      setProgress(
        `${recovered.length} galleries ready to review · ${unavailable} unavailable · ${targets.length - recovered.length - unavailable} unresolved`,
      );
    },
    onError: (error) =>
      setProgress(error instanceof Error ? error.message : "The Facebook scan failed."),
  });
  const restore = useMutation({
    mutationFn: async () => {
      const rows = payload.trim()
        ? (JSON.parse(payload) as RecoveredPhotoListing[])
        : candidates.filter((item) => checked[item.sourceUrl]);
      if (!confirmed || !Array.isArray(rows) || rows.length < 1 || rows.length > 75)
        throw new Error("Confirm the verified sources and enter 1–75 listings.");
      setResult([]);
      for (const row of rows) {
        try {
          const response = await stage({
            data: {
              sourceProfileUrl: row.sourceProfileUrl,
              mode: "restore_photos",
              authorized: true,
              items: [row],
            },
          });
          const summary = response.updated === 1 ? "Restored" : "Held";
          setResult((previous) => [...previous, `${summary} — ${row.title}`]);
        } catch (error) {
          const message = error instanceof Error ? error.message : "Photo recovery failed.";
          setResult((previous) => [
            ...previous,
            `Held — ${row?.title ?? "Unknown item"}. ${message}`,
          ]);
        }
      }
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Invalid recovery data."),
  });

  return (
    <main className="mx-auto max-w-[720px] space-y-4 px-4 py-10 sm:px-6">
      <h1 className="text-[22px] font-semibold">Restore Facebook listing photos</h1>
      <p className="text-sm text-muted-foreground">
        Verify availability and compare the original gallery with each held listing before
        restoring. Each entry needs the Facebook seller profile URL, listing URL, title, price in
        cents, and photo URLs.
      </p>
      <button
        type="button"
        disabled={scan.isPending || restore.isPending}
        onClick={() => scan.mutate()}
        className="h-10 rounded-md border border-input px-3 text-sm font-semibold disabled:opacity-50"
      >
        Check held Facebook listings
      </button>
      {progress && (
        <p aria-live="polite" className="text-sm">
          {progress}
        </p>
      )}
      {candidates.length > 0 && (
        <div className="grid gap-3">
          {candidates.map((item) => (
            <section key={item.sourceUrl} className="grid gap-2 rounded-md border border-input p-3">
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={Boolean(checked[item.sourceUrl])}
                  onChange={(event) =>
                    setChecked({ ...checked, [item.sourceUrl]: event.target.checked })
                  }
                />
                {item.title}
              </label>
              <div className="flex gap-1 overflow-x-auto">
                {item.photoUrls.map((url) => (
                  <img
                    key={url}
                    src={url}
                    alt={item.title}
                    loading="lazy"
                    className="h-24 w-24 shrink-0 rounded object-contain"
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          restore.mutate();
        }}
      >
        <label className="grid gap-1 text-sm">
          Manually verified listings (optional JSON)
          <textarea
            rows={8}
            disabled={restore.isPending}
            value={payload}
            onChange={(event) => setPayload(event.target.value)}
            className="rounded-md border border-input bg-background px-3 py-2 font-mono text-xs"
          />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={restore.isPending}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          I verified each listing is available and these photos belong to it.
        </label>
        <button
          type="submit"
          disabled={!confirmed || restore.isPending || scan.isPending}
          className="h-10 w-fit rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {restore.isPending ? "Restoring…" : "Restore verified listings"}
        </button>
      </form>
      {result.length > 0 && (
        <ul aria-live="polite" className="space-y-1 text-sm">
          {result.map((message, index) => (
            <li key={index}>{message}</li>
          ))}
        </ul>
      )}
    </main>
  );
}

const conditions = [
  ["new_with_tags", "New"],
  ["new_without_tags", "New, no tags"],
  // Facebook calls this grade "Used - Like New"; it maps to Bluebird's
  // existing used_excellent enum without changing the marketplace-wide
  // condition taxonomy.
  ["used_excellent", "Used — like new"],
  ["used_good", "Used — good"],
  ["not_applicable", "Not applicable"],
] as const;

const statusLabels: Record<string, string> = {
  draft: "New",
  needs_update: "Needs update",
  possibly_removed: "Sold or removed at the source",
};

// React sanitizes any href prop that starts with "javascript:" (replacing it
// with a thrown-error placeholder) as an XSS precaution, so a plain
// `<a href={bookmarkletHref}>` can never work for a bookmarklet. Setting the
// attribute directly on the DOM node bypasses React's prop diffing entirely.
function BookmarkletLink() {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    ref.current?.setAttribute("href", bookmarkletHref);
  }, []);
  return (
    <a
      ref={ref}
      onClick={(e) => e.preventDefault()}
      draggable
      className="inline-flex h-9 cursor-grab items-center rounded-md border border-input bg-background px-3 text-[12px] font-semibold"
      title="Drag this to your bookmarks bar -- clicking it here won't run it."
    >
      📥 GemList FB Import
    </a>
  );
}

import {
  canonicalImportSource,
  mayInferScanAbsence,
  runImportRows,
  type ScanEvidence,
  scannableProfiles,
  sanitizeStagingFailures,
  STAGING_FAILURE_LABELS,
  type StagingFailure,
} from "@/lib/import-refresh";
import { Button } from "@/components/ui/button";

const DAY_MS = 24 * 60 * 60 * 1000;

type ProfileScanReport = {
  sourceProfileUrl: string;
  sellerName?: string;
  scanned: number;
  readable?: number;
  skipped?: number;
  discovered: number;
  expected?: number;
  scan: ScanEvidence;
  seenUrls: string[];
  results: FbImportItemInput[];
  unreadableReasons?: unknown;
  sourceIssue?: string;
};

function ImportedSellers() {
  const queryClient = useQueryClient();
  const fetchProfiles = useServerFn(getFacebookImportProfiles);
  const fetchTargets = useServerFn(getFacebookRefreshTargets);
  const fetchClaims = useServerFn(getManagedImportSellers);
  const archiveSource = useServerFn(setFacebookImportSourceArchived);
  const claims = useQuery({ queryKey: ["managed-import-sellers"], queryFn: () => fetchClaims() });
  const [showRemoved, setShowRemoved] = useState(false);
  const [sellerSearch, setSellerSearch] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const archiveMutation = useMutation({
    mutationFn: (input: { profile: string; archived: boolean }) => archiveSource({ data: input }),
    onSuccess: async (_r, input) => {
      setConfirmRemove(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["fb-import-profiles"] }),
        queryClient.invalidateQueries({ queryKey: ["fb-import-items"] }),
        queryClient.invalidateQueries({ queryKey: ["managed-import-sellers"] }),
      ]);
      toast.success(
        input.archived
          ? "Import removed. You can restore it from Removed imports."
          : "Import restored.",
      );
    },
    onError: (e) => toast.error(e.message),
  });
  const stage = useImportStage();
  const profilesQuery = useQuery({
    queryKey: ["fb-import-profiles"],
    queryFn: () => fetchProfiles(),
  });
  const data = profilesQuery.data ?? [];
  const activeCount = data.filter((profile) => !profile.archivedAt).length;
  const removedCount = data.length - activeCount;

  const [extensionConnection, setExtensionConnection] = useState<ImportExtensionConnection>({
    status: "checking",
  });
  const checkExtension = useRef<() => void>(() => {});
  const extensionReady = extensionConnection.status === "ready";
  const [runningImport, setRunningImport] = useState<ImportRunStatus | null>(null);
  const [importStatusKnown, setImportStatusKnown] = useState(false);
  const [importJournal, setImportJournal] = useState<ImportJournal>();
  useEffect(
    () =>
      watchImportRun(window, (run, journal) => {
        setImportStatusKnown(true);
        setRunningImport(run);
        if (journal) setImportJournal(journal);
      }),
    [],
  );
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [activeScan, setActiveScan] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [scanReports, setScanReports] = useState<
    Array<{
      profile: string;
      scanned: number;
      discovered: number;
      expected: number;
      newCount: number;
      changed: number;
      removed: number;
      preserved: number;
      recaptured: number;
      unread: number;
      failed: number;
      complete: boolean;
      failures: StagingFailure[];
      unreadGroups: UnreadableDiagnostic[];
      sourceIssue?: string;
    }>
  >([]);
  const [scanAuthorized, setScanAuthorized] = useState(false);
  const [unreadReport, setUnreadReport] = useState<UnreadableDiagnostic[] | null>(null);

  useEffect(() => {
    const connection = connectImportExtension(window, setExtensionConnection);
    checkExtension.current = connection.check;
    return () => {
      checkExtension.current = () => {};
      connection.dispose();
    };
  }, []);

  const refreshMutation = useMutation({
    onMutate: () => setScanMessage(null),
    mutationFn: async (profileUrl: string | null | { recover: true }) => {
      if (!extensionReady)
        throw new Error(
          "Reload Bluebird Listing Import 1.5.10 or newer in Chrome, then refresh this page.",
        );
      if (!scanAuthorized) throw new Error("Confirm permission to scan these sellers first.");
      setScanReports([]);
      let newCount = 0,
        changed = 0,
        unread = 0,
        failed = 0;
      const diagnostics: UnreadableDiagnostic[] = [];
      const stageReport = async (report: ProfileScanReport, requestId?: string) => {
        const sellerFailures: StagingFailure[] = [];
        let sellerNew = 0,
          sellerChanged = 0,
          sellerRemoved = 0,
          sellerPreserved = 0,
          sellerRecaptured = 0,
          sellerFailed = 0;
        const unique = new Map(
          report.results.map((item) => {
            try {
              return [
                canonicalImportSource(report.sourceProfileUrl, item.sourceUrl),
                item,
              ] as const;
            } catch {
              // The server reports invalid rows individually.
              return [item.sourceUrl, item] as const;
            }
          }),
        );
        // Stage in bounded, idempotent chunks that share one batch, so a 300+
        // inventory costs a handful of requests instead of one per listing.
        const rows = [...unique.values()];
        let batchId: string | undefined;
        for (let i = 0; i < rows.length; i += REFRESH_STAGE_CHUNK) {
          const chunk = rows.slice(i, i + REFRESH_STAGE_CHUNK);
          setActiveScan(
            `${report.sourceProfileUrl} · Staging ${Math.min(i + chunk.length, rows.length)}/${rows.length} source results`,
          );
          try {
            const result = await stage({
              data: {
                sourceProfileUrl: report.sourceProfileUrl,
                sellerName: report.sellerName,
                mode: "refresh",
                authorized: scanAuthorized,
                items: chunk,
                ...(batchId ? { batchId } : {}),
              },
            });
            batchId = result.batchId;
            sellerNew += result.staged;
            sellerChanged += result.updated;
            sellerRemoved += result.flaggedRemoved;
            sellerPreserved += result.preservedActive ?? 0;
            sellerRecaptured += result.recaptured ?? 0;
            sellerFailed += result.failed;
            const safe = sanitizeStagingFailures(result.failures, chunk.length, i);
            sellerFailures.push(...safe);
            // Older extension/server diagnostics never invent a cause.
            if (safe.length < result.failed) {
              const indexes = new Set(safe.map((f) => f.rowIndex));
              for (let n = 0; n < chunk.length && indexes.size < result.failed; n++) {
                if (indexes.has(i + n)) continue;
                sellerFailures.push({ rowIndex: i + n, reason: "staging_write_failed" });
                indexes.add(i + n);
              }
            }
          } catch {
            // A failed request leaves every row in the chunk unchanged and retryable.
            sellerFailed += chunk.length;
            sellerFailures.push(
              ...chunk.map((_, n) => ({ rowIndex: i + n, reason: "request_interrupted" })),
            );
          }
        }
        const evidence = { ...report.scan, unreadable: report.scan.unreadable + sellerFailed };
        setScanReports((current) => [
          ...current,
          {
            profile: report.sourceProfileUrl,
            scanned: report.scanned,
            discovered: report.discovered,
            expected: report.expected ?? 0,
            newCount: sellerNew,
            changed: sellerChanged,
            removed: sellerRemoved,
            preserved: sellerPreserved,
            recaptured: sellerRecaptured,
            unread: report.scan.unreadable,
            failed: sellerFailed,
            complete: mayInferScanAbsence(evidence),
            failures: sellerFailures,
            sourceIssue: report.sourceIssue,
            unreadGroups: groupUnreadable(report.unreadableReasons, report.scan.unreadable),
          },
        ]);
        newCount += sellerNew;
        changed += sellerChanged;
        unread += report.scan.unreadable;
        failed += sellerFailed;
        diagnostics.push(...groupUnreadable(report.unreadableReasons, report.scan.unreadable));
        if (requestId && report.results.length && !sellerFailed) {
          await requestImportReport("gemlist-ext-saved", {
            requestId,
            sourceProfileUrl: report.sourceProfileUrl,
            staged: sellerNew,
            updated: sellerChanged,
          }).catch(() => {
            /* The server save succeeded; recovery remains safe to retry. */
          });
        }
        await queryClient.invalidateQueries({ queryKey: ["fb-import-items"] });
        await queryClient.invalidateQueries({ queryKey: ["fb-import-profiles"] });
      };
      if (profileUrl && typeof profileUrl === "object") {
        for (const entry of importJournal?.pending ?? []) {
          const { report } = await requestImportReport<ProfileScanReport>(
            "gemlist-ext-report",
            entry,
          );
          if (report) await stageReport(report, entry.requestId);
        }
      } else {
        const all = await fetchTargets();
        // Paused sellers are never scanned: skip them before the extension
        // opens any source page. Staging rejects them server-side too.
        const { requested, profiles } = scannableProfiles(
          (data ?? []).filter((p) => !p.archivedAt),
          profileUrl,
        );
        if (!profiles.length)
          throw new Error(
            requested.length
              ? "This seller paused sync. Resume sync before scanning their profile."
              : "No seller profiles to scan.",
          );
        const requestId = crypto.randomUUID();
        setProgress({ done: 0, total: profiles.length });
        const journalSupported = supportsImportRunStatus(extensionConnection.version ?? "", 13);
        const targetsByProfile = new Map<string, typeof all>();
        for (const target of all) {
          const targets = targetsByProfile.get(target.sourceProfileUrl);
          if (targets) targets.push(target);
          else targetsByProfile.set(target.sourceProfileUrl, [target]);
        }
        let staging = Promise.resolve();
        const received = new Set<string>();
        const scanError = await requestSellerImportScan<ProfileScanReport>(
          window,
          {
            requestId,
            streamReports: journalSupported,
            profiles: profiles.map((p) => ({
              sourceProfileUrl: p.sourceProfileUrl,
              targets: targetsByProfile.get(p.sourceProfileUrl) ?? [],
            })),
          },
          extensionConnection.version ?? "",
          (progress) => {
            setActiveScan(
              progress.message ?? `Reading ${progress.done ?? 0}/${progress.total ?? 0}`,
            );
            setProgress({ done: progress.done ?? 0, total: progress.total ?? profiles.length });
          },
          (report) => {
            if (
              !profiles.some((p) => p.sourceProfileUrl === report?.sourceProfileUrl) ||
              received.has(report.sourceProfileUrl)
            )
              return;
            received.add(report.sourceProfileUrl);
            staging = staging.then(() =>
              stageReport(report, journalSupported ? requestId : undefined),
            );
            // A listener can receive several reports before the server finishes staging.
            void staging.catch(() => {});
          },
        );
        await staging;
        if (scanError && !received.size) throw new Error(scanError);
        if (scanError) setScanMessage(scanError);
        for (const profile of profiles.filter((p) => !received.has(p.sourceProfileUrl))) {
          setScanReports((current) => [
            ...current,
            {
              profile: profile.sourceProfileUrl,
              scanned: 0,
              discovered: 0,
              expected: 0,
              newCount: 0,
              changed: 0,
              removed: 0,
              preserved: 0,
              recaptured: 0,
              unread: 0,
              failed: 1,
              complete: false,
              failures: [{ rowIndex: 0, reason: "request_interrupted" }],
              unreadGroups: [],
            },
          ]);
        }
      }
      return {
        newCount,
        changed,
        unread,
        failed,
        unreadGroups: diagnostics,
      };
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["fb-import-items"] });
      await queryClient.invalidateQueries({ queryKey: ["fb-import-profiles"] });
      setUnreadReport(result.unread ? result.unreadGroups : null);
      const reportToast = result.failed || result.unread ? toast.warning : toast.success;
      reportToast(
        `${result.newCount} new and ${result.changed} updates queued for review.` +
          (result.failed
            ? ` ${result.failed} results could not be saved; see details below.`
            : "") +
          (result.unread
            ? `. ${result.unread} couldn't be read and were left unchanged — see the breakdown under Imported sellers.`
            : "."),
      );
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Could not refresh.";
      setScanMessage(message);
      toast.error(message);
    },
    onSettled: () => {
      setProgress(null);
      setActiveScan("");
    },
  });

  const previousReadIssues = (importJournal?.last?.readIssues ?? []).filter(
    (issue) =>
      data.some((seller) => seller.sourceProfileUrl === issue.sourceProfileUrl) &&
      !scanReports.some((report) => report.profile === issue.sourceProfileUrl),
  );

  return (
    <section className="rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-[240px] flex-1">
          <h2 className="text-[13px] font-semibold">Imported sellers</h2>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
            Refresh finds new listings and prepares updates for review. It never queues removals or
            takes existing listings offline. Missing, unavailable, blocked, or unreadable source
            pages leave Bluebird listings live. Remove sold listings separately after checking their
            status.
          </p>
        </div>
        <label className="text-xs">
          <input
            type="checkbox"
            checked={scanAuthorized}
            onChange={(e) => {
              setScanAuthorized(e.target.checked);
              if (e.target.checked && !extensionReady) checkExtension.current();
            }}
          />{" "}
          Sellers authorized these scans.
        </label>
        <Button
          type="button"
          onClick={() => refreshMutation.mutate(null)}
          disabled={
            !data.length ||
            !extensionReady ||
            !scanAuthorized ||
            refreshMutation.isPending ||
            !!runningImport
          }
          title={
            !extensionReady
              ? "Connect the import extension first."
              : !scanAuthorized
                ? "Confirm seller authorization first."
                : undefined
          }
          className="h-9 rounded-md bg-primary px-3 text-[12px] font-semibold text-primary-foreground disabled:opacity-50"
        >
          {refreshMutation.isPending && progress
            ? runningImport || activeScan
              ? `Checking ${progress.done}/${progress.total}…`
              : "Starting scan…"
            : "Refresh all"}
        </Button>
      </div>
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 text-xs ${extensionReady ? "bg-emerald-50/60 text-emerald-900" : "bg-amber-50 text-amber-950"}`}
      >
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {extensionReady
              ? `Import extension connected · v${extensionConnection.version}`
              : extensionConnection.status === "checking"
                ? "Checking import extension…"
                : extensionConnection.status === "outdated"
                  ? `Update the import extension · v${extensionConnection.version} detected`
                  : "Refresh needs the Bluebird Listing Import extension"}
          </p>
          {!extensionReady && extensionConnection.status !== "checking" ? (
            <p className="mt-1 leading-relaxed">
              The authorization checkbox confirms permission; the extension provides the scanner. In
              this Chrome profile, open Extensions → Manage extensions, enable or reload Bluebird
              Listing Import (1.5.10 or newer), then reload this page. If you only just enabled it,
              reload the page so it can connect.
            </p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={extensionConnection.status === "checking" || refreshMutation.isPending}
          onClick={() => checkExtension.current()}
        >
          {extensionConnection.status === "checking" ? "Checking…" : "Check extension again"}
        </Button>
      </div>
      <div className="border-b border-border p-3">
        <FacebookGroupImport extensionVersion={extensionConnection.version} />
      </div>
      {profilesQuery.isPending && (
        <p role="status" className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
          Loading imported sellers…
        </p>
      )}
      {profilesQuery.isError && (
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 text-xs">
          <p role="status">Couldn't load imported sellers.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={profilesQuery.isFetching}
            onClick={() => void profilesQuery.refetch()}
          >
            Retry loading sellers
          </Button>
        </div>
      )}
      {scanMessage && (
        <p role="status" className="border-b border-border px-4 py-2 text-xs text-amber-950">
          {scanMessage}
        </p>
      )}
      {refreshMutation.isPending && progress && !runningImport && !activeScan && (
        <p role="status" className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
          Waiting for Chrome to start the scan…
        </p>
      )}
      {importStatusKnown &&
        !runningImport &&
        !importJournal?.last &&
        !refreshMutation.isPending &&
        !scanMessage && (
          <p
            role="status"
            className="border-b border-border px-4 py-2 text-xs text-muted-foreground"
          >
            No importer running. Ready for your next refresh.
          </p>
        )}
      {importJournal?.last && !runningImport && (
        <div role="status" className="border-b border-border px-4 py-3 text-xs">
          <p className="font-semibold">
            {importJournal.last.phase === "completed"
              ? "Last seller scan completed"
              : importJournal.last.phase === "partial"
                ? "Last seller scan was incomplete"
                : "Last seller scan stopped before finishing"}
          </p>
          <p className="mt-1">
            {importJournal.last.done} of {importJournal.last.total} sellers scanned
            {importJournal.last.incomplete > 0
              ? ` · ${importJournal.last.incomplete} incomplete`
              : ""}
            {importJournal.last.message ? ` · ${importJournal.last.message}` : ""}
          </p>
          {typeof importJournal.last.staged === "number" && (
            <p className="mt-1">
              {importJournal.last.staged} new · {importJournal.last.updated ?? 0} updates queued for
              review
            </p>
          )}
          {previousReadIssues.length > 0 && (
            <details className="mt-2">
              <summary>Why listings could not be read</summary>
              <ul className="mt-1 space-y-2">
                {previousReadIssues.map((issue) => {
                  const seller = data.find(
                    (entry) => entry.sourceProfileUrl === issue.sourceProfileUrl,
                  );
                  const groups = groupUnreadable(issue.unreadableReasons, issue.unreadable);
                  const sourceReason = issue.sourceIssue ?? "";
                  return (
                    <li key={issue.sourceProfileUrl}>
                      <strong>
                        {seller?.sellerName || sourceSiteName(issue.sourceProfileUrl)}
                      </strong>
                      {issue.unreadable > 0 && ` · ${issue.unreadable} unread`}
                      <ul className="mt-1 space-y-1">
                        {groups.map((group) => (
                          <li key={`${group.site}-${group.reason}`}>
                            {group.count} · {UNREADABLE_REASON_LABELS[group.reason]}
                          </li>
                        ))}
                        {Object.hasOwn(UNREADABLE_REASON_LABELS, sourceReason) &&
                          !groups.some((group) => group.reason === sourceReason) && (
                            <li>{UNREADABLE_REASON_LABELS[sourceReason]}</li>
                          )}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
        </div>
      )}
      {!!importJournal?.pending.length && !refreshMutation.isPending && !runningImport && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 text-xs">
          <span>
            {importJournal.pending.length} seller scan results waiting to be saved for review.
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!extensionReady || !scanAuthorized}
            onClick={() => refreshMutation.mutate({ recover: true })}
          >
            Save scan results
          </Button>
        </div>
      )}
      {importJournal?.journalError && (
        <p role="status" className="border-b border-border px-4 py-3 text-xs">
          Chrome could not load scan recovery data. Check the extension connection.
        </p>
      )}
      {runningImport && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-blue-50 px-4 py-3 text-xs text-primary"
        >
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              Importer running ·{" "}
              {data?.find((seller) => seller.sourceProfileUrl === runningImport.sourceProfileUrl)
                ?.sellerName || runningImport.label}
            </p>
            <p className="mt-1 break-words">
              {runningImport.message}
              {runningImport.done != null && runningImport.total != null
                ? ` · ${runningImport.done}/${runningImport.total} listings`
                : ""}
            </p>
            <p className="mt-1 text-muted-foreground">
              Started{" "}
              {new Date(runningImport.startedAt).toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
              })}
              . Reader windows may be behind your other windows. Let this run finish before starting
              another.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              window.postMessage({ type: "gemlist-ext-show-import" }, window.location.origin)
            }
          >
            Show running importer
          </Button>
        </div>
      )}
      {extensionReady &&
        extensionConnection.version &&
        !supportsImportRunStatus(extensionConnection.version, 13) && (
          <p className="border-b border-border px-4 py-3 text-xs text-muted-foreground">
            Update to Bluebird Listing Import v1.5.13 to recover completed seller scans if Chrome or
            this page closes.
          </p>
        )}
      {refreshMutation.isPending && activeScan && !runningImport && (
        <p role="status" className="p-4 text-xs break-words">
          {activeScan}
        </p>
      )}
      {scanReports.length > 0 && (
        <ul role="status" className="border-b border-border p-4 text-xs space-y-2">
          {scanReports.map((r) => (
            <li key={r.profile} className="rounded-md border border-border p-3">
              <span className="font-semibold">
                {data?.find((p) => p.sourceProfileUrl === r.profile)?.sellerName ||
                  sourceSiteName(r.profile)}{" "}
                · {sourceSiteName(r.profile)}
              </span>
              <p className="mt-1">
                Queued for review: {r.newCount} new · {r.changed} updates. Existing listing
                visibility was preserved. Nothing applied automatically.
              </p>
              {r.recaptured > 0 && (
                <p className="mt-1">
                  {r.recaptured} available, previously cleared items returned for review.
                </p>
              )}
              {r.preserved > 0 && (
                <p className="mt-1">
                  Kept {r.preserved} existing listings live despite an unavailable source response.
                </p>
              )}
              <p className="mt-1 text-muted-foreground">
                Processed {r.scanned} listing URLs · Found {r.discovered} on the seller page
                {r.expected > 0 && <span> · Source reports {r.expected}</span>}
              </p>
              <p className="mt-1">
                {r.complete
                  ? "Full scan completed."
                  : r.unread || r.failed
                    ? `${r.unread} pages could not be read; ${r.failed} results could not be saved. Retry this seller after checking the details below.`
                    : "Could not confirm the end of the seller's inventory. Unseen listings were left unchanged."}
              </p>
              {r.sourceIssue === "marketplace_ineligible" && (
                <p className="mt-1">{UNREADABLE_REASON_LABELS.marketplace_ineligible}</p>
              )}
              {r.sourceIssue === "rate_limited" && (
                <p className="mt-1">
                  The source rate-limited requests. Try this seller again later.
                </p>
              )}
              {(r.sourceIssue === "verification_incomplete" ||
                r.sourceIssue === "challenge_detected") && (
                <p className="mt-1">
                  The source asked for verification. Complete its check during the next scan.
                </p>
              )}
              {r.unreadGroups.length > 0 && (
                <details className="mt-2">
                  <summary>Why {r.unread} pages could not be read</summary>
                  <ul className="mt-1 space-y-1">
                    {r.unreadGroups.map((g) => (
                      <li key={`${g.site}-${g.reason}`}>
                        {g.count} · {UNREADABLE_REASON_LABELS[g.reason]}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {r.failures.length > 0 && (
                <details className="mt-1">
                  <summary>Why {r.failed} results could not be saved</summary>
                  <ul className="mt-1 space-y-1">
                    {r.failures.map((f) => (
                      <li key={`${f.rowIndex}-${f.reason}`}>
                        Result row {f.rowIndex + 1} · {STAGING_FAILURE_LABELS[f.reason]}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {unreadReport && (
        <div role="status" className="border-b border-border bg-secondary/50 px-4 py-3 text-[12px]">
          <div className="flex items-start justify-between gap-3">
            <p className="font-semibold">
              {unreadReport.reduce((sum, g) => sum + g.count, 0)} listing(s) couldn't be read. Those
              records were left unchanged.
            </p>
            <button type="button" className="underline" onClick={() => setUnreadReport(null)}>
              Hide
            </button>
          </div>
          <ul className="mt-2 space-y-1">
            {unreadReport.map((g) => (
              <li key={`${g.site}-${g.reason}`}>
                <span className="numeric font-medium">{g.count}</span> · {g.site} ·{" "}
                <code>{g.reason}</code> · {UNREADABLE_REASON_LABELS[g.reason]}
              </li>
            ))}
          </ul>
        </div>
      )}
      <details className="group/seller-list">
        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-xs hover:bg-secondary/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary group-open/seller-list:border-b group-open/seller-list:border-border [&::-webkit-details-marker]:hidden">
          <span className="font-semibold">Seller list</span>
          {profilesQuery.isSuccess && (
            <span className="text-muted-foreground">
              {activeCount} active · {removedCount} removed
            </span>
          )}
          <CaretDown
            aria-hidden="true"
            size={16}
            className="ml-auto shrink-0 group-open/seller-list:rotate-180"
          />
        </summary>
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <input
            aria-label="Search imported sellers"
            placeholder="Search seller or platform"
            value={sellerSearch}
            onChange={(e) => setSellerSearch(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-xs sm:max-w-xs"
          />
          <Button
            variant={showRemoved ? "outline" : "secondary"}
            size="sm"
            onClick={() => setShowRemoved(false)}
          >
            Active imports ({activeCount})
          </Button>
          <Button
            variant={showRemoved ? "secondary" : "outline"}
            size="sm"
            onClick={() => setShowRemoved(true)}
          >
            Removed imports ({removedCount})
          </Button>
        </div>
        {claims.isError && (
          <p role="alert" className="p-4 text-xs">
            Claim status could not load.{" "}
            <button className="underline" onClick={() => void claims.refetch()}>
              Retry
            </button>
          </p>
        )}
        <ul className="divide-y divide-border">
          {data
            .filter((p) => Boolean(p.archivedAt) === showRemoved)
            .filter((p) => {
              const claim = claims.data?.find(
                (c) => queueProfileKey(c.profile) === queueProfileKey(p.sourceProfileUrl),
              );
              return `${claim?.name ?? p.sellerName ?? ""} ${claim?.username ?? ""} ${sourceSiteName(p.sourceProfileUrl)} ${p.sourceProfileUrl}`
                .toLowerCase()
                .includes(sellerSearch.toLowerCase());
            })
            .map((profile) => {
              const claim = claims.data?.find(
                (c) => queueProfileKey(c.profile) === queueProfileKey(profile.sourceProfileUrl),
              );
              const name =
                claim?.name ||
                profile.sellerName ||
                sourceSiteName(profile.sourceProfileUrl) + " seller";
              const days = Math.max(
                0,
                Math.floor((Date.now() - new Date(profile.lastStagedAt).getTime()) / DAY_MS),
              );
              return (
                <li
                  key={profile.sourceProfileUrl}
                  className="relative px-4 py-3"
                  data-import-profile={profile.sourceProfileUrl}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1 basis-52">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold break-words">{name}</h3>
                        {claim?.username && (
                          <span className="text-[11px] text-muted-foreground">
                            @{claim.username}
                          </span>
                        )}
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
                          {sourceSiteName(profile.sourceProfileUrl)}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {profile.archivedAt ? "Removed" : (claim?.status ?? "Not linked")}
                          {profile.syncPaused && !profile.archivedAt ? " · Sync paused" : ""}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {profile.publishedCount} live · {profile.offlineCount} offline ·{" "}
                        {profile.openCount} pending review · refreshed{" "}
                        {days === 0 ? "today" : `${days} days ago`}
                      </p>
                    </div>
                    {profile.archivedAt ? (
                      <Button
                        size="sm"
                        className="sm:mr-[128px]"
                        variant="outline"
                        disabled={archiveMutation.isPending}
                        onClick={() =>
                          archiveMutation.mutate({
                            profile: profile.sourceProfileUrl,
                            archived: false,
                          })
                        }
                      >
                        Restore import
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="sm:mr-[128px]"
                        variant="outline"
                        onClick={() => refreshMutation.mutate(profile.sourceProfileUrl)}
                        disabled={
                          !extensionReady ||
                          !scanAuthorized ||
                          refreshMutation.isPending ||
                          !!runningImport ||
                          profile.syncPaused
                        }
                      >
                        Refresh
                      </Button>
                    )}
                  </div>
                  <details className="group mt-2 text-xs sm:mt-0">
                    <summary className="w-fit cursor-pointer rounded-md border border-input bg-background px-3 py-1.5 font-medium hover:bg-secondary sm:absolute sm:top-3 sm:right-4">
                      Manage seller
                    </summary>
                    <div className="mt-3 space-y-3 rounded-xl bg-secondary/40 p-3">
                      {!profile.archivedAt && claims.isSuccess && (
                        <SellerClaimControls
                          seller={claim}
                          profile={profile.sourceProfileUrl}
                          name={name}
                        />
                      )}
                      {claim?.expiresAt && claim.status === "Unclaimed" && (
                        <p className="text-[11px] text-muted-foreground">
                          Claim link expires {new Date(claim.expiresAt).toLocaleDateString()}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {profile.sellerSlug && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                void navigator.clipboard
                                  .writeText(sellerShareUrl(profile.sellerSlug!))
                                  .then(() => toast.success("Storefront link copied."))
                                  .catch(() => toast.error("Couldn't copy the link."))
                              }
                            >
                              Copy storefront link
                            </Button>
                            <Button size="sm" variant="outline" asChild>
                              <a
                                href={`/sellers/${profile.sellerSlug}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                View storefront
                              </a>
                            </Button>
                          </>
                        )}
                        <Button size="sm" variant="outline" asChild>
                          <a href={profile.sourceProfileUrl} target="_blank" rel="noreferrer">
                            Open source profile
                          </a>
                        </Button>
                        {!profile.archivedAt && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-destructive"
                            onClick={() => setConfirmRemove(profile.sourceProfileUrl)}
                          >
                            Remove import
                          </Button>
                        )}
                      </div>
                      {confirmRemove === profile.sourceProfileUrl && (
                        <div
                          role="alert"
                          className="space-y-3 rounded-lg border border-border bg-background p-3"
                        >
                          <p>
                            Remove {name} from imports and stop refreshing this source? Its{" "}
                            {profile.openCount} pending items will be hidden. Published listings,
                            seller accounts, claim links and buyer messages stay intact. You can
                            restore the import at any time.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="destructive"
                              size="sm"
                              disabled={archiveMutation.isPending}
                              onClick={() =>
                                archiveMutation.mutate({
                                  profile: profile.sourceProfileUrl,
                                  archived: true,
                                })
                              }
                            >
                              Confirm remove import
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setConfirmRemove(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </details>
                </li>
              );
            })}
        </ul>
        {profilesQuery.isSuccess && (showRemoved ? removedCount : activeCount) === 0 && (
          <p className="p-4 text-xs text-muted-foreground">
            {showRemoved
              ? "No removed imports. Removed sources can be restored here."
              : "No active imports."}
          </p>
        )}
      </details>
    </section>
  );
}

function StageForm() {
  const queryClient = useQueryClient();
  const stage = useImportStage();

  const [profileUrl, setProfileUrl] = useState("");
  const [itemsJson, setItemsJson] = useState("");

  const mutation = useMutation({
    mutationFn: async (override?: { profileUrl: string; itemsJson: string }) => {
      const sourceProfileUrl = override?.profileUrl ?? profileUrl;
      let parsed: unknown;
      try {
        parsed = JSON.parse(override?.itemsJson ?? itemsJson);
      } catch {
        throw new Error("Paste valid JSON of the extracted listings.");
      }
      // Accept either a bare array, or { sellerName, items } if the
      // extraction happened to capture the seller's name from their profile.
      const sellerName =
        parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? String((parsed as { sellerName?: string }).sellerName ?? "")
          : "";
      const items = Array.isArray(parsed) ? parsed : (parsed as { items?: unknown }).items;
      if (!Array.isArray(items)) throw new Error("Expected a JSON array of listings.");

      const totals = { staged: 0, updated: 0, failed: 0 };
      for (const item of items) {
        try {
          const result = await stage({
            data: {
              sourceProfileUrl,
              sellerName: sellerName || undefined,
              items: [item as FbImportItemInput],
            },
          });
          totals.staged += result.staged;
          totals.updated += result.updated;
          totals.failed += result.failed;
        } catch {
          totals.failed++;
        }
      }
      return totals;
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["fb-import-items"] });
      await queryClient.invalidateQueries({ queryKey: ["fb-import-profiles"] });
      toast.success(
        `Staged ${result.staged} new, ${result.updated} changed. ${result.failed} failed.`,
      );
      if (!result.failed) setItemsJson("");
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not stage this batch."),
  });

  // The Chrome extension posts the extracted batch straight to this page
  // (same origin only) and it fills the form; the admin still clicks
  // Stage batch themselves. Staging is gated server-side to admins.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; text?: unknown; requestId?: string } | null;
      if (data?.type !== "gemlist-fb-import" || typeof data.text !== "string") return;
      try {
        const parsed = JSON.parse(data.text) as { sourceProfileUrl?: string };
        const url = String(parsed?.sourceProfileUrl ?? "");
        setProfileUrl(url);
        setItemsJson(data.text);
        window.postMessage(
          { type: "gemlist-fb-import-received", requestId: data.requestId },
          window.location.origin,
        );
        toast.success("Batch received from the extension. Click Stage batch when ready.");
      } catch {
        toast.error("The extension sent data that wasn't valid JSON.");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        toast.error("Clipboard is empty.");
        return;
      }
      const parsed = JSON.parse(text);
      const url =
        parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? String((parsed as { sourceProfileUrl?: string }).sourceProfileUrl ?? "")
          : "";
      if (url) setProfileUrl(url);
      setItemsJson(text);
      toast.success("Pasted from clipboard. Review the profile URL, then stage.");
    } catch {
      toast.error("Clipboard didn't contain valid JSON from the bookmarklet.");
    }
  };

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="text-[14px] font-semibold">Stage a batch</h2>
      <p className="mt-1 max-w-[700px] text-[12.5px] leading-relaxed text-muted-foreground">
        With a live browser session, walk the seller's Facebook Marketplace profile, KSL listings
        page, Vinted profile, Whatnot shop or supported dealer inventory and every listing's detail
        page, then hand the extracted data to Bluebird below.
      </p>
      <div className="mt-3 rounded-md border border-dashed border-border bg-secondary/40 p-3">
        <p className="text-[12px] font-semibold">
          Option A: Chrome extension{" "}
          <span className="font-normal text-muted-foreground">
            (fully automatic, including scrolling)
          </span>
        </p>
        <p className="mt-1 max-w-[700px] text-[11.5px] leading-relaxed text-muted-foreground">
          One-time setup, in your own Chrome: open <code>chrome://extensions</code>, turn on{" "}
          <strong>Developer mode</strong> (top right), click <strong>Load unpacked</strong>, and
          select the <code>tools/fb-import-extension</code> folder from your local copy of this
          repo. Then, on a seller's Facebook Marketplace profile, KSL listings page
          (classifieds.ksl.com/search/member/...), Vinted profile, Whatnot profile or supported
          dealer inventory page, click the extension's icon in your toolbar -- it scrolls, fetches
          every listing's details, and copies the result to your clipboard on its own. (Facebook's
          grid ignores a script-faked scroll, so the extension uses Chrome's own debugger API to
          send a real one -- you'll see a brief "started debugging this browser" notice each run;
          that's expected. Version 1.5 or newer uses two reusable reader windows for imports and all
          Refresh actions; if a site asks you to verify you're human, complete the check there and
          the import carries on.)
        </p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-dashed border-border bg-secondary/40 p-3">
        <div>
          <p className="text-[12px] font-semibold">
            Option B: Bookmarklet{" "}
            <span className="font-normal text-muted-foreground">(no install, one manual step)</span>
          </p>
          <div className="mt-2">
            <BookmarkletLink />
          </div>
        </div>
        <p className="max-w-[380px] text-[11.5px] leading-relaxed text-muted-foreground">
          Drag that to your bookmarks bar once. On a seller's profile page, click it, scroll down
          through their listings yourself until no new ones appear (Facebook only loads more as you
          actually scroll), click "Done scrolling", then "Fetch details", then "Copy JSON".
        </p>
        <button
          type="button"
          onClick={pasteFromClipboard}
          className="ml-auto inline-flex h-9 items-center rounded-md bg-primary px-3 text-[12px] font-semibold text-primary-foreground"
        >
          Paste from clipboard
        </button>
      </div>
      <form
        className="mt-4 grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate(undefined);
        }}
      >
        <label className="text-[12px] font-medium sm:col-span-2">
          Seller or dealer inventory URL
          <input
            required
            value={profileUrl}
            onChange={(e) => setProfileUrl(e.target.value)}
            placeholder="https://www.facebook.com/marketplace/profile/..."
            className="mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          />
        </label>
        <label className="text-[12px] font-medium sm:col-span-2">
          Extracted listings (JSON array)
          <textarea
            required
            rows={8}
            value={itemsJson}
            onChange={(e) => setItemsJson(e.target.value)}
            placeholder='[{"sourceUrl": "...", "title": "...", ...}]'
            className="mt-1.5 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-[11.5px]"
          />
        </label>
        <button
          type="submit"
          disabled={mutation.isPending}
          className="inline-flex h-10 w-fit items-center rounded-md bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground disabled:opacity-50"
        >
          {mutation.isPending ? "Staging…" : "Stage batch"}
        </button>
      </form>
    </section>
  );
}

function ReviewRow({
  item,
  selected,
  onToggleSelected,
  onDirtyChange,
  publishError,
}: {
  item: FbImportItem;
  selected: boolean;
  onToggleSelected: (checked: boolean) => void;
  onDirtyChange: (id: string, dirty: boolean) => void;
  publishError?: string;
}) {
  const queryClient = useQueryClient();
  const keep = useServerFn(keepBluebirdImportVersion);
  const keepMutation = useMutation({
    mutationFn: () => keep({ data: { itemId: item.id } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["fb-import-items"] });
    },
    onError: (e) => toast.error(e.message),
  });

  const updateItem = useServerFn(updateFacebookImportItem);
  const discardItem = useServerFn(discardFacebookImportItem);

  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description ?? "");
  const [price, setPrice] = useState((item.priceCents / 100).toFixed(2));
  const priceCents = dollarsToCents(price);
  const priceHintId = useId();
  const [condition, setCondition] = useState(item.condition ?? "used_good");
  const [categorySlug, setCategorySlug] = useState(item.categorySlug);
  const [subcategory, setSubcategory] = useState(
    importedSubcategory(item.categorySlug, item.itemDetails),
  );
  const subcategoryOptions =
    fieldsForClassifiedItem(categorySlug).find(
      (field) => field.key === importSubcategoryField(categorySlug),
    )?.options ?? [];
  const [city, setCity] = useState(item.city);
  const [state, setState] = useState(item.state);
  const unknownIdahoCity = state === "ID" && city.trim() !== "" && !findIdahoPlace(city);
  const [region, setRegion] = useState(item.region);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    onDirtyChange(item.id, dirty);
  }, [dirty, item.id, onDirtyChange]);

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!Number.isFinite(priceCents) || priceCents > 1_000_000_000)
        throw new Error("Enter a price from $0 to $10,000,000. Use $0 for Free.");
      return updateItem({
        data: {
          itemId: item.id,
          title,
          description,
          priceCents,
          condition,
          categorySlug,
          subcategory,
          itemDetails: item.itemDetails,
          city,
          state,
          region,
        },
      });
    },
    onSuccess: async () => {
      setDirty(false);
      await queryClient.invalidateQueries({ queryKey: ["fb-import-items"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not save this listing."),
  });

  const discardMutation = useMutation({
    mutationFn: () => discardItem({ data: { itemId: item.id } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["fb-import-items"] });
      toast.success("Cleared from review. An available, unpublished item can return on refresh.");
    },
  });

  return (
    <li
      id={`import-item-${item.id}`}
      className="scroll-mt-24 border-b border-border p-4 last:border-b-0"
    >
      <div className="flex flex-wrap items-start gap-4">
        <label className="mt-1 flex items-center">
          <input
            type="checkbox"
            checked={selected}
            onChange={(e) => onToggleSelected(e.target.checked)}
            aria-label={`Include ${item.title}`}
          />
        </label>
        <div className="flex gap-2">
          {item.photoUrls.length ? (
            item.photoUrls
              .slice(0, 3)
              .map((url) => (
                <img
                  key={url}
                  src={url}
                  alt=""
                  className="h-16 w-16 shrink-0 rounded-md border border-border object-cover"
                />
              ))
          ) : (
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-md border border-dashed border-border text-[9px] text-muted-foreground">
              No photo
            </div>
          )}
        </div>
        <div className="min-w-[280px] flex-1">
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {statusLabels[item.status] ?? item.status}
            </span>
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-primary hover:underline"
            >
              View on {sourceSiteName(item.sourceUrl)}
            </a>
          </div>
          {item.status === "needs_update" && item.previousPriceCents != null ? (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Previous price {formatClassifiedPrice(item.previousPriceCents)}
            </p>
          ) : null}
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="text-[11px] font-medium">
              Title
              <input
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setDirty(true);
                }}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-[12.5px]"
              />
            </label>
            <div>
              <label className="block text-[11px] font-medium">
                Price (USD)
                <input
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    setDirty(true);
                  }}
                  inputMode="decimal"
                  aria-describedby={priceHintId}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-[12.5px]"
                />
              </label>
              <p id={priceHintId} className="mt-1 text-[11px] text-muted-foreground">
                {priceCents === 0
                  ? item.itemDetails?.priceOnRequest === "true"
                    ? "Call for price"
                    : "Free"
                  : "Enter 0 for Free"}
              </p>
            </div>
            <label className="text-[11px] font-medium">
              Category
              <select
                value={categorySlug}
                onChange={(e) => {
                  setCategorySlug(e.target.value);
                  setSubcategory("");
                  setDirty(true);
                }}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-[12.5px]"
              >
                {classifiedCategories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[11px] font-medium">
              Subcategory
              <input
                value={subcategory}
                list={`import-subcategory-${item.id}`}
                onChange={(e) => {
                  setSubcategory(e.target.value);
                  setDirty(true);
                }}
                placeholder="Choose or enter a subcategory"
                maxLength={200}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-[12.5px]"
              />
              <datalist id={`import-subcategory-${item.id}`}>
                {subcategoryOptions.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            </label>
            <label className="text-[11px] font-medium">
              Condition
              <select
                value={condition}
                onChange={(e) => {
                  setCondition(e.target.value);
                  setDirty(true);
                }}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-[12.5px]"
              >
                {conditions.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[11px] font-medium">
              City
              {state === "ID" ? (
                <IdahoCityPicker
                  value={city}
                  onChange={(next) => {
                    setCity(next);
                    setDirty(true);
                  }}
                  invalid={unknownIdahoCity}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-[12.5px]"
                />
              ) : (
                <input
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    setDirty(true);
                  }}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-[12.5px]"
                />
              )}
              {!city.trim() && (
                <span className="mt-1 block font-normal text-destructive">
                  Choose this listing&apos;s city before publishing.
                </span>
              )}
              {unknownIdahoCity && (
                <span className="mt-1 block font-normal text-destructive">
                  Not a listed Idaho city; pick the nearest one so distance search finds it.
                </span>
              )}
            </label>
            <label className="text-[11px] font-medium">
              State (2-letter)
              <input
                value={state}
                maxLength={2}
                onChange={(e) => {
                  setState(e.target.value.toUpperCase());
                  setDirty(true);
                }}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-[12.5px] uppercase"
              />
            </label>
            <label className="text-[11px] font-medium sm:col-span-2">
              Region / area {state === "ID" ? "(set from the city)" : "(optional)"}
              <input
                value={region}
                onChange={(e) => {
                  setRegion(e.target.value);
                  setDirty(true);
                }}
                placeholder="Treasure Valley, Southwest Idaho, ..."
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-[12.5px]"
              />
            </label>
            <label className="text-[11px] font-medium sm:col-span-2">
              Description
              <textarea
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setDirty(true);
                }}
                rows={3}
                className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-[12.5px]"
              />
            </label>
          </div>
          {publishError && (
            <p
              role="alert"
              className="mt-3 rounded-md bg-destructive/10 p-3 text-sm text-destructive"
            >
              {publishError}
            </p>
          )}
          {item.syncConflict && (
            <div role="alert" className="mt-3 rounded-xl bg-secondary p-3 text-sm">
              <p>{item.syncConflict}</p>
              <button
                type="button"
                className="mt-2 underline"
                disabled={keepMutation.isPending}
                onClick={() => keepMutation.mutate()}
              >
                Keep Bluebird version and clear this sync change
              </button>
            </div>
          )}
          <div className="mt-2 flex gap-2">
            {dirty ? (
              <button
                type="button"
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending}
                className="h-8 rounded-md bg-primary px-3 text-[11.5px] font-semibold text-primary-foreground disabled:opacity-50"
              >
                Save changes
              </button>
            ) : null}
            {dirty ? (
              <button
                type="button"
                onClick={() => {
                  setTitle(item.title);
                  setDescription(item.description ?? "");
                  setPrice((item.priceCents / 100).toFixed(2));
                  setCondition(item.condition ?? "used_good");
                  setCategorySlug(item.categorySlug);
                  setSubcategory(importedSubcategory(item.categorySlug, item.itemDetails));
                  setCity(item.city);
                  setState(item.state);
                  setRegion(item.region);
                  setDirty(false);
                }}
                className="h-8 rounded-md border border-input px-3 text-[11.5px] font-medium hover:bg-secondary"
              >
                Revert edits
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => discardMutation.mutate()}
              disabled={discardMutation.isPending}
              className="h-8 rounded-md border border-input px-3 text-[11.5px] font-medium text-destructive hover:bg-secondary"
            >
              Clear from review
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}

function FbImportPage() {
  const fetchItems = useServerFn(getFacebookImportItems);
  const publish = useServerFn(publishFacebookImportItems);
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["fb-import-items"],
    queryFn: () => fetchItems(),
  });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sellerEmail, setSellerEmail] = useState("");
  const [publishMode, setPublishMode] = useState<"managed" | "linked">("managed");
  const [authorized, setAuthorized] = useState(false);
  const [claimUrl, setClaimUrl] = useState("");
  const [sellerDisplayName, setSellerDisplayName] = useState("");
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [applyProgress, setApplyProgress] = useState<{ done: number; total: number } | null>(null);
  const [publishErrors, setPublishErrors] = useState<Record<string, string>>({});
  const [approveAllOpen, setApproveAllOpen] = useState(false);
  const [approveAllAuthorized, setApproveAllAuthorized] = useState(false);
  const onDirtyChange = useCallback((id: string, dirty: boolean) => {
    setDirtyIds((current) => {
      if (current.has(id) === dirty) return current;
      const next = new Set(current);
      if (dirty) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const hasUnsavedSelection = Array.from(selectedIds).some((id) => dirtyIds.has(id));
  const fetchProfileNames = useServerFn(getFacebookImportProfiles);
  const { data: profileRows } = useQuery({
    queryKey: ["fb-import-profiles"],
    queryFn: () => fetchProfileNames(),
  });
  const profileNames = Object.fromEntries(
    (profileRows ?? [])
      .filter((p) => p.sellerName)
      .map((p) => [queueProfileKey(p.sourceProfileUrl), p.sellerName as string]),
  );
  const [visibleRows, setVisibleRows] = useState(50);
  const queueItems = data ?? [];
  const sellerGroups = groupQueueBySeller(queueItems, profileNames);
  const pausedProfiles = new Set(
    (profileRows ?? [])
      .filter((profile) => profile.syncPaused || profile.archivedAt)
      .map((profile) => queueProfileKey(profile.sourceProfileUrl)),
  );
  const queueApproval = planQueueApproval(queueItems, dirtyIds, pausedProfiles);
  const approvalCount = queueApproval.itemIds.length;
  const approvalLabel = `Approve ${approvalCount} ${approvalCount === 1 ? "listing" : "listings"}`;
  const approvalActions = [
    queueApproval.newCount > 0 && `publish ${queueApproval.newCount} new`,
    queueApproval.updateCount > 0 &&
      `apply ${queueApproval.updateCount} ${queueApproval.updateCount === 1 ? "update" : "updates"}`,
  ]
    .filter(Boolean)
    .join(" and ");
  const selectedSellerKeys = selectedProfiles(queueItems, selectedIds);
  const blocker = publishBlocker({
    items: queueItems,
    selectedIds,
    dirtyIds,
    authorized,
    linkedNeedsEmail: false,
  });
  const actionSummary = blocker ? null : describeAction(queueItems, selectedIds);
  const selectSeller = (profile: string) =>
    setSelectedIds(new Set(sellerGroups.find((g) => g.profile === profile)?.itemIds ?? []));

  // Items that have been discarded or published drop out of the selection.
  useEffect(() => {
    if (!data) return;
    setSelectedIds((current) => {
      const live = new Set(data.map((item) => item.id));
      const next = new Set([...current].filter((id) => live.has(id)));
      return next.size === current.size ? current : next;
    });
    // Only re-run when the set of item ids actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.map((item) => item.id).join(",")]);

  const toggleSelected = (itemId: string, checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(itemId);
      else next.delete(itemId);
      return next;
    });
  };

  const publishMutation = useMutation({
    mutationFn: async ({
      itemIds,
      ...destination
    }: {
      itemIds: string[];
      mode: "managed" | "linked";
      authorized: boolean;
      sellerEmail?: string;
      sellerDisplayName?: string;
    }) => {
      setApplyProgress({ done: 0, total: itemIds.length });
      const { results, failures } = await runImportRows(
        itemIds,
        (id) =>
          publish({
            data: { ...destination, itemIds: [id] },
          }),
        (done, total) => setApplyProgress({ done, total }),
      );
      const itemFailures = [...failures, ...results.flatMap((r) => r.itemFailures)];
      return {
        created: results.reduce((n, r) => n + r.created, 0),
        updated: results.reduce((n, r) => n + r.updated, 0),
        removed: results.reduce((n, r) => n + r.removed, 0),
        errors: itemFailures.length,
        itemFailures,
      };
    },
    onSuccess: async (result) => {
      setPublishErrors(
        Object.fromEntries(
          (result.itemFailures ?? []).map((failure) => [failure.itemId, failure.message]),
        ),
      );
      await queryClient.invalidateQueries({ queryKey: ["managed-import-sellers"] });
      await queryClient.invalidateQueries({ queryKey: ["fb-import-items"] });
      await queryClient.invalidateQueries({ queryKey: ["fb-import-profiles"] });
      setSelectedIds(new Set((result.itemFailures ?? []).map((failure) => failure.itemId)));
      const applied = result.created + result.updated + result.removed;
      if (result.errors)
        toast.error(
          `${result.errors} listing(s) need attention. See the errors in Pending review.`,
        );
      if (applied)
        toast.success(
          `Published ${result.created}, updated ${result.updated}, removed ${result.removed}.`,
        );
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not apply the listings."),
  });

  const setCategory = useServerFn(setFacebookImportItemsCategory);
  const [bulkCategory, setBulkCategory] = useState("");
  const bulkCategoryMutation = useMutation({
    mutationFn: async () => {
      let items = 0;
      const ids = [...selectedIds];
      for (let i = 0; i < ids.length; i += 100)
        items += (
          await setCategory({
            data: { itemIds: ids.slice(i, i + 100), categorySlug: bulkCategory },
          })
        ).items;
      return { items };
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["fb-import-items"] });
      toast.success(`Set the category on ${result.items} listing(s).`);
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not set the category."),
  });

  const setCityFn = useServerFn(setFacebookImportItemsCity);
  const [bulkCity, setBulkCity] = useState("");
  const [bulkCityOnlyMissing, setBulkCityOnlyMissing] = useState(true);
  const bulkCityMutation = useMutation({
    mutationFn: async () => {
      let items = 0;
      const ids = [...selectedIds];
      for (let i = 0; i < ids.length; i += 100)
        items += (
          await setCityFn({
            data: {
              itemIds: ids.slice(i, i + 100),
              city: bulkCity,
              onlyMissing: bulkCityOnlyMissing,
            },
          })
        ).items;
      return { items, city: bulkCity };
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["fb-import-items"] });
      toast.success(`Set ${result.city} on ${result.items} listing(s).`);
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not set the city."),
  });

  const clearAll = useServerFn(discardAllFacebookImportItems);
  const clearAllMutation = useMutation({
    mutationFn: () => clearAll(),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["fb-import-items"] });
      setSelectedIds(new Set());
      toast.success(`Cleared ${result.cleared} listing(s).`);
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not clear the list."),
  });
  const queueBusy =
    publishMutation.isPending ||
    clearAllMutation.isPending ||
    bulkCategoryMutation.isPending ||
    bulkCityMutation.isPending;

  return (
    <main className="mx-auto max-w-[1000px] space-y-6 px-4 py-10 sm:px-6">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-primary">
          Bluebird operations
        </p>
        <h1 className="mt-1 text-[22px] font-semibold tracking-tight">Seller listing import</h1>
        <p className="mt-1 max-w-[720px] text-[13px] leading-relaxed text-muted-foreground">
          Import listings from authorized sellers on Facebook Marketplace, KSL, Vinted, Whatnot, and
          supported dealer websites. Review new listings and updates before publishing them under
          the correct seller account.
        </p>
      </div>

      <PhotoStorageStatus />
      <StageForm />

      <ImportedSellers />
      {claimUrl && <ClaimLinkResult url={claimUrl} onClose={() => setClaimUrl("")} />}
      <ManagedSellerOperations />

      <fieldset
        aria-labelledby="pending-imports"
        disabled={publishMutation.isPending}
        className="min-w-0 rounded-lg border border-border bg-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <h2 id="pending-imports" className="text-[13px] font-semibold">
              Pending review{" "}
              <span className="numeric text-muted-foreground">{queueItems.length}</span>
            </h2>
            <AlertDialog
              open={approveAllOpen}
              onOpenChange={(open) => {
                setApproveAllOpen(open);
                if (!open) setApproveAllAuthorized(false);
              }}
            >
              <AlertDialogTrigger asChild>
                <Button type="button" size="sm" disabled={queueBusy || !approvalCount}>
                  Approve all
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent className="w-[calc(100%-2rem)] rounded-lg">
                <AlertDialogHeader className="text-left">
                  <AlertDialogTitle>{approvalLabel}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {approvalCount > 0
                      ? `Bluebird will ${approvalActions} across ${queueApproval.sellerCount} ${queueApproval.sellerCount === 1 ? "seller" : "sellers"}. Each listing goes to its own seller account.`
                      : "There are no listings ready for approval."}
                    {queueApproval.skippedCount > 0 &&
                      ` ${queueApproval.skippedCount} ${queueApproval.skippedCount === 1 ? "needs" : "need"} separate review and will stay in the queue.`}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={approveAllAuthorized}
                    onChange={(event) => setApproveAllAuthorized(event.target.checked)}
                  />
                  I confirm that these sellers authorized Bluebird to import and manage their
                  listings.
                </label>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    disabled={!approveAllAuthorized || !approvalCount || queueBusy}
                    onClick={() =>
                      publishMutation.mutate({
                        itemIds: queueApproval.itemIds,
                        mode: "managed",
                        authorized: approveAllAuthorized,
                      })
                    }
                  >
                    {approvalLabel}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Publishing destination"
              value={publishMode}
              onChange={(e) => setPublishMode(e.target.value as "managed" | "linked")}
              className="field text-sm"
            >
              <option value="managed">Auto-detect seller account</option>
              <option value="linked">Link existing account by email</option>
            </select>
            {publishMode === "linked" && (
              <input
                type="email"
                value={sellerEmail}
                onChange={(e) => setSellerEmail(e.target.value)}
                placeholder="Seller's email"
                title="Existing seller account email; not needed for an already linked imported profile"
                className="h-9 w-[180px] rounded-md border border-input bg-background px-2 text-[12px]"
              />
            )}
            <input
              value={sellerDisplayName}
              onChange={(e) => setSellerDisplayName(e.target.value)}
              placeholder="Display name (optional)"
              className="h-9 w-[180px] rounded-md border border-input bg-background px-2 text-[12px]"
            />
            <label className="flex max-w-[280px] items-start gap-2 text-xs">
              <input
                type="checkbox"
                checked={authorized}
                onChange={(e) => setAuthorized(e.target.checked)}
              />
              The seller authorized Bluebird to import and manage these listings.
            </label>
            <button
              type="button"
              onClick={() =>
                publishMutation.mutate({
                  itemIds: [...selectedIds],
                  sellerEmail,
                  mode: publishMode,
                  authorized,
                  sellerDisplayName: sellerDisplayName || undefined,
                })
              }
              disabled={queueBusy || blocker !== null}
              aria-describedby="publish-blocker"
              className="h-9 rounded-md bg-primary px-3 text-[12px] font-semibold text-primary-foreground disabled:opacity-50"
            >
              Apply selected listings
            </button>
            <button
              type="button"
              onClick={() => {
                if (!data?.length) return;
                if (
                  !window.confirm(
                    `Clear all ${data.length} items from review? Nothing will be published. Available, never-published items can return on a later refresh.`,
                  )
                )
                  return;
                clearAllMutation.mutate();
              }}
              disabled={clearAllMutation.isPending || !data?.length}
              className="h-9 rounded-md border border-input px-3 text-[12px] font-medium text-destructive hover:bg-secondary disabled:opacity-50"
            >
              {clearAllMutation.isPending ? "Clearing…" : "Clear review queue"}
            </button>
          </div>
        </div>
        <p
          id="publish-blocker"
          role="status"
          className={`px-4 pt-3 text-xs ${blocker ? "text-primary" : "text-muted-foreground"}`}
        >
          {publishMutation.isPending
            ? `Applying ${applyProgress?.done ?? 0} of ${applyProgress?.total ?? 0} listings. Keep this tab open.`
            : selectedIds.size
              ? (blocker ?? `${actionSummary}.`)
              : null}
        </p>
        {data?.some((item) => publishErrors[item.id] || item.syncConflict) && (
          <details
            open
            className="mx-4 mt-3 rounded-xl border border-amber-500/30 bg-amber-50/40 p-3 text-xs"
          >
            <summary className="cursor-pointer font-semibold">Listings needing attention</summary>
            <ul className="mt-2 space-y-2">
              {data
                .filter((item) => publishErrors[item.id] || item.syncConflict)
                .map((item) => (
                  <li key={item.id}>
                    <a className="font-medium underline" href={`#import-item-${item.id}`}>
                      {item.title}
                    </a>
                    <p className="mt-0.5 text-muted-foreground">
                      {publishErrors[item.id] || item.syncConflict}
                    </p>
                  </li>
                ))}
            </ul>
          </details>
        )}
        {sellerGroups.length > 0 && (
          <div className="px-4 pt-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] font-medium">Approve by seller</p>
              <button
                type="button"
                className="text-[12px] underline disabled:opacity-50"
                disabled={!selectedIds.size}
                onClick={() => setSelectedIds(new Set())}
              >
                Clear selection
              </button>
            </div>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {sellerGroups.map((g) => {
                const active =
                  selectedSellerKeys.length === 1 && selectedSellerKeys[0] === g.profile;
                const picked = g.itemIds.filter((id) => selectedIds.has(id)).length;
                return (
                  <li
                    key={g.profile}
                    className={`rounded-md border p-3 text-[12px] ${active ? "border-primary" : "border-border"}`}
                  >
                    <p className="break-words font-semibold">
                      {g.name} <span className="font-normal text-muted-foreground">· {g.site}</span>
                    </p>
                    <p className="mt-0.5 text-muted-foreground">
                      {g.newCount} new · {g.updateCount} needs update · {g.removedCount} sold or
                      removed{picked ? ` · ${picked} selected` : ""}
                    </p>
                    <button
                      type="button"
                      className="mt-2 h-8 rounded-md border border-input px-3 font-medium hover:bg-secondary"
                      onClick={() => selectSeller(g.profile)}
                    >
                      {active && picked === g.itemIds.length
                        ? "All selected"
                        : `Select all ${g.itemIds.length} from this seller`}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
          <span className="text-[12px] font-medium">Set category for selected</span>
          <select
            aria-label="Category for selected listings"
            value={bulkCategory}
            onChange={(e) => setBulkCategory(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2 text-[12px]"
          >
            <option value="">Choose a category</option>
            {classifiedCategories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => bulkCategoryMutation.mutate()}
            disabled={
              !bulkCategory ||
              !selectedIds.size ||
              hasUnsavedSelection ||
              bulkCategoryMutation.isPending
            }
            className="h-9 rounded-md border border-input px-3 text-[12px] font-medium hover:bg-secondary disabled:opacity-50"
          >
            {bulkCategoryMutation.isPending ? "Applying…" : `Apply to ${selectedIds.size} selected`}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
          <span className="text-[12px] font-medium">Set city for selected</span>
          <IdahoCityPicker
            value={bulkCity}
            onChange={setBulkCity}
            invalid={bulkCity.trim() !== "" && !findIdahoPlace(bulkCity)}
            placeholder="Idaho city"
            className="h-9 w-48 rounded-md border border-input bg-background px-2 text-[12px]"
          />
          <label className="flex items-center gap-1.5 text-[12px]">
            <input
              type="checkbox"
              checked={bulkCityOnlyMissing}
              onChange={(e) => setBulkCityOnlyMissing(e.target.checked)}
            />
            Only listings without a city
          </label>
          <button
            type="button"
            onClick={() => bulkCityMutation.mutate()}
            disabled={
              !findIdahoPlace(bulkCity) ||
              !selectedIds.size ||
              hasUnsavedSelection ||
              bulkCityMutation.isPending
            }
            className="h-9 rounded-md border border-input px-3 text-[12px] font-medium hover:bg-secondary disabled:opacity-50"
          >
            {bulkCityMutation.isPending ? "Applying…" : `Apply to ${selectedIds.size} selected`}
          </button>
        </div>

        {isLoading ? (
          <p className="px-4 py-8 text-[12.5px] text-muted-foreground">Loading…</p>
        ) : !data?.length ? (
          <p className="px-4 py-8 text-[12.5px] text-muted-foreground">
            Nothing staged. Stage a batch above to get started.
          </p>
        ) : (
          <ul>
            <li className="p-4 text-xs">
              Showing {Math.min(visibleRows, data.length)} of {data.length} rows ·{" "}
              {selectedIds.size} selected across the full queue
            </li>
            {data.slice(0, visibleRows).map((item) => (
              <ReviewRow
                // Remount when the category or city changes elsewhere (bulk set) so
                // the row's own form shows the new value.
                key={`${item.id}:${item.categorySlug}:${item.city}:${importedSubcategory(item.categorySlug, item.itemDetails)}`}
                item={item}
                selected={selectedIds.has(item.id)}
                onToggleSelected={(checked) => toggleSelected(item.id, checked)}
                onDirtyChange={onDirtyChange}
                publishError={publishErrors[item.id]}
              />
            ))}
            {visibleRows < data.length && (
              <li className="p-4">
                <Button variant="outline" onClick={() => setVisibleRows((n) => n + 50)}>
                  Show next 50 ({data.length - visibleRows} remaining)
                </Button>
              </li>
            )}
          </ul>
        )}
      </fieldset>
    </main>
  );
}

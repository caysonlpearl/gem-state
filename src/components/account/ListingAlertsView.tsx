import { AlertDeliverySettings } from "./AlertDeliverySettings";
import type { RequestedAlertDelivery } from "../../lib/requested-alert-delivery";
import { useEffect, useState, type FormEvent } from "react";
import type {
  ListingAlert,
  ListingAlertChange,
  ListingAlertScreen,
} from "../../lib/listing-alerts-contract";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const field = "min-h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
const button = "min-h-11 rounded-lg px-3 py-2 text-sm font-semibold text-primary";
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Could not load My Alerts. Try again.";

type SelectedAlert = {
  listingId: string;
  title: string;
  kind: ListingAlert["kind"];
  initial?: ListingAlert;
};
type PendingAlert = { input: ListingAlertChange; key: string };

export function ListingAlertsView({
  listingId,
  kind,
  load,
  save,
  saveDelivery,
  listingHref,
}: {
  listingId?: string;
  kind?: ListingAlert["kind"];
  load: (listingId?: string) => Promise<ListingAlertScreen>;
  save: (input: ListingAlertChange) => Promise<unknown>;
  saveDelivery?: (input: RequestedAlertDelivery) => Promise<RequestedAlertDelivery>;
  listingHref: (id: string) => string;
}) {
  const [data, setData] = useState<ListingAlertScreen | null>(null);
  const [selection, setSelection] = useState<SelectedAlert | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<PendingAlert | null>(null);
  useEffect(() => {
    let active = true;
    setError("");
    void load(listingId)
      .then((result) => {
        if (!active) return;
        setData(result);
        if (result.listing && kind) {
          const listing = result.listing;
          setSelection({
            listingId: listing.id,
            title: listing.title,
            kind,
            initial: result.items.find((row) => row.listingId === listing.id && row.kind === kind),
          });
        } else if (listingId && !result.listing)
          setError("This listing is currently unavailable for alerts.");
      })
      .catch((failure) => {
        if (active) setError(errorMessage(failure));
      });
    return () => {
      active = false;
    };
  }, [listingId, kind, load, attempt]);

  async function commit(input: Omit<ListingAlertChange, "revision">) {
    if (busy) return;
    const key = JSON.stringify(input);
    const change =
      pending?.key === key ? pending.input : { ...input, revision: crypto.randomUUID() };
    setPending({ key, input: change });
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await save(change);
      setPending(null);
      setSelection(null);
      setNotice(input.enabled ? "Alert saved." : "Alert canceled.");
      setData(await load());
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function snooze(row: ListingAlert) {
    const now = Date.now();
    const day = 86400000;
    const when = Math.max(now, Date.parse(row.remindAt ?? "") || 0) + day;
    if (when > now + 365 * day) {
      setError("A reminder can be scheduled up to one year ahead.");
      return;
    }
    void commit({
      listingId: row.listingId,
      kind: "reminder",
      enabled: true,
      email: row.email,
      targetCents: null,
      remindAt: new Date(when).toISOString(),
      previous: row.revision,
    });
  }

  return (
    <section
      className="my-5 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6"
      aria-label="My Alerts"
    >
      <h2 className="text-xl font-bold">My Alerts</h2>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {!data ? (
        error ? (
          <button type="button" className={button} onClick={() => setAttempt((value) => value + 1)}>
            Retry
          </button>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            Loading alerts…
          </p>
        )
      ) : (
        <>
          {data.delivery && saveDelivery && !listingId && (
            <AlertDeliverySettings initial={data.delivery} save={saveDelivery} />
          )}
          {selection && (
            <ListingAlertEditor
              key={`${selection.listingId}:${selection.kind}:${selection.initial?.revision ?? "new"}`}
              selected={selection}
              busy={busy}
              close={() => setSelection(null)}
              commit={commit}
            />
          )}
          {data.items.length ? (
            <ul className="divide-y divide-border">
              {data.items.map((row) => (
                <li
                  key={`${row.listingId}:${row.kind}`}
                  className="flex flex-wrap items-center justify-between gap-x-4 py-3"
                >
                  <div className="min-w-0">
                    <a
                      className="break-words text-sm font-semibold hover:underline"
                      href={listingHref(row.listingId)}
                    >
                      {row.title}
                    </a>
                    <p className="text-xs text-muted-foreground">
                      {row.kind === "price"
                        ? `Target ${money.format((row.targetCents ?? 0) / 100)}`
                        : `Reminder ${new Date(row.remindAt ?? "").toLocaleString()}`}
                      {row.delivered ? " · Delivered" : row.enabled ? " · Active" : " · Canceled"}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className={button}
                      disabled={busy}
                      onClick={() => setSelection({ ...row, initial: row })}
                    >
                      {row.enabled ? "Edit" : "Set again"}
                    </button>
                    {row.enabled && row.kind === "reminder" && (
                      <button
                        type="button"
                        className={button}
                        disabled={busy}
                        onClick={() => snooze(row)}
                      >
                        Snooze 1 day
                      </button>
                    )}
                    {row.enabled && (
                      <button
                        type="button"
                        className={button}
                        disabled={busy}
                        onClick={() =>
                          void commit({
                            listingId: row.listingId,
                            kind: row.kind,
                            enabled: false,
                            email: row.email,
                            targetCents: row.targetCents,
                            remindAt: row.remindAt,
                            previous: row.revision,
                          })
                        }
                      >
                        Cancel alert
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            !selection && (
              <p className="text-sm text-muted-foreground">
                Set a price watch or a reminder on a listing.
              </p>
            )
          )}
        </>
      )}
    </section>
  );
}

function ListingAlertEditor({
  selected,
  busy,
  close,
  commit,
}: {
  selected: SelectedAlert;
  busy: boolean;
  close: () => void;
  commit: (input: Omit<ListingAlertChange, "revision">) => Promise<void>;
}) {
  const initialTime = selected.initial?.remindAt ? new Date(selected.initial.remindAt) : null;
  const localTime = initialTime
    ? new Date(+initialTime - initialTime.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
    : "";
  const [amount, setAmount] = useState(
    selected.initial?.targetCents ? String(selected.initial.targetCents / 100) : "",
  );
  const [time, setTime] = useState(localTime);
  const [email, setEmail] = useState(selected.initial?.email ?? false);
  function submit(event: FormEvent) {
    event.preventDefault();
    const remindAt = selected.kind === "reminder" ? new Date(time) : null;
    if (remindAt && !Number.isFinite(+remindAt)) return;
    void commit({
      listingId: selected.listingId,
      kind: selected.kind,
      enabled: true,
      email,
      targetCents: selected.kind === "price" ? Math.round(Number(amount) * 100) : null,
      remindAt: remindAt?.toISOString() ?? null,
      previous: selected.initial?.revision ?? null,
    });
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-border p-4">
      <h3 className="break-words font-semibold">{selected.title}</h3>
      {selected.kind === "price" ? (
        <label className="block text-sm font-medium">
          Target price (USD)
          <input
            className={field}
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            max="100000000"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
      ) : (
        <label className="block text-sm font-medium">
          Remind me at
          <input
            className={field}
            type="datetime-local"
            required
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
      )}
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} /> Also
        email me
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
          type="submit"
          disabled={busy}
        >
          {busy ? "Saving…" : selected.kind === "price" ? "Save price watch" : "Set reminder"}
        </button>
        <button className={button} type="button" onClick={close} disabled={busy}>
          Close
        </button>
      </div>
    </form>
  );
}

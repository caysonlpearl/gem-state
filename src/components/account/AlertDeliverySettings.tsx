import { useState } from "react";
import type { RequestedAlertDelivery } from "../../lib/requested-alert-delivery";

const field = "min-h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
const time = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const minutes = (clock: string) => {
  const [hours, remainder] = clock.split(":").map(Number);
  return hours * 60 + remainder;
};

export function AlertDeliverySettings({
  initial,
  save,
}: {
  initial: RequestedAlertDelivery;
  save: (settings: RequestedAlertDelivery) => Promise<RequestedAlertDelivery>;
}) {
  const [settings, setSettings] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const quiet = settings.quietStart !== null;
  const timeZones = [
    ...new Set([
      settings.timeZone,
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      "America/Boise",
      "America/Denver",
      "America/Phoenix",
      "America/Los_Angeles",
      "America/Chicago",
      "America/New_York",
    ]),
  ].sort();

  return (
    <form
      className="space-y-3 rounded-xl border border-border p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setMessage("");
        setError("");
        try {
          setSettings(await save(settings));
          setMessage("Delivery settings saved.");
        } catch (failure) {
          setError(
            failure instanceof Error ? failure.message : "Could not save delivery settings.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={busy} className="space-y-3">
        <legend className="text-sm font-semibold">Alert delivery</legend>
        <p className="text-xs text-muted-foreground">
          Your requested alerts still appear in your Bluebird inbox. Phone notifications also use
          your device settings, and email uses each alert’s email setting.
        </p>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="inline-flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={settings.phone}
              onChange={(event) => setSettings({ ...settings, phone: event.target.checked })}
            />
            Phone notifications
          </label>
          <label className="inline-flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={settings.email}
              onChange={(event) => setSettings({ ...settings, email: event.target.checked })}
            />
            Email notifications
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span>Saved-search delivery</span>
            <select
              className={field}
              value={settings.frequency}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  frequency: event.target.value === "daily" ? "daily" : "as_requested",
                })
              }
            >
              <option value="as_requested">As matches arrive</option>
              <option value="daily">At 9 a.m. daily</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span>Time zone</span>
            <select
              className={field}
              value={settings.timeZone}
              onChange={(event) => setSettings({ ...settings, timeZone: event.target.value })}
            >
              {timeZones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="inline-flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={quiet}
            onChange={(event) =>
              setSettings({
                ...settings,
                quietStart: event.target.checked ? 21 * 60 : null,
                quietEnd: event.target.checked ? 8 * 60 : null,
              })
            }
          />
          Quiet hours
        </label>
        {quiet && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span>Quiet hours start</span>
              <input
                required
                type="time"
                className={field}
                value={time(settings.quietStart ?? 0)}
                onChange={(event) => {
                  if (event.target.value)
                    setSettings({ ...settings, quietStart: minutes(event.target.value) });
                }}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span>Quiet hours end</span>
              <input
                required
                type="time"
                className={field}
                value={time(settings.quietEnd ?? 0)}
                onChange={(event) => {
                  if (event.target.value)
                    setSettings({ ...settings, quietEnd: minutes(event.target.value) });
                }}
              />
            </label>
          </div>
        )}
        <button
          type="submit"
          className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
        >
          {busy ? "Saving…" : "Save delivery settings"}
        </button>
      </fieldset>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

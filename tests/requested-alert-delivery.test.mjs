import test from "node:test";
import assert from "node:assert/strict";
import {
  nextRequestedDelivery,
  standardRequestedAlertDelivery,
  requestedAlertDeliveryChange,
} from "../src/lib/requested-alert-delivery.ts";

const preferences = { ...standardRequestedAlertDelivery, timeZone: "America/Los_Angeles" };
const at = (value) => Date.parse(value);
const next = (choice, channel, created, now, match = true) =>
  nextRequestedDelivery({ ...preferences, ...choice }, channel, at(created), at(now), match);

test("requested delivery only pauses a disabled channel and carries quiet hours across midnight", () => {
  const before = "2026-12-22T19:00:00-08:00";
  const during = "2026-12-22T23:15:00-08:00";
  const quiet = { quietStart: 22 * 60, quietEnd: 7 * 60 };
  assert.equal(next({ phone: false }, "phone", before, before), null);
  assert.equal(next({ phone: false }, "email", before, before), at(before));
  assert.equal(next(quiet, "phone", before, during), at("2026-12-23T07:00:00-08:00"));
  assert.equal(next(quiet, "email", before, during), at("2026-12-23T07:00:00-08:00"));
});

test("daily timing applies to search matches while price watches and reminders keep their timing", () => {
  const daily = { frequency: "daily" };
  const before = "2026-12-22T07:00:00-08:00";
  const after = "2026-12-22T10:00:00-08:00";
  assert.equal(next(daily, "phone", before, before), at("2026-12-22T09:00:00-08:00"));
  assert.equal(next(daily, "email", after, after), at("2026-12-23T09:00:00-08:00"));
  assert.equal(next(daily, "email", after, after, false), at(after));
});

test("quiet hours handle a skipped local time and reject invalid choices", () => {
  const start = "2026-03-08T01:45:00-08:00";
  const quiet = { quietStart: 22 * 60, quietEnd: 2 * 60 + 30 };
  assert.equal(next(quiet, "phone", start, start), at("2026-03-08T03:00:00-07:00"));
  assert.equal(
    requestedAlertDeliveryChange.safeParse({ ...preferences, quietStart: 60 }).success,
    false,
  );
  assert.equal(
    requestedAlertDeliveryChange.safeParse({ ...preferences, timeZone: "Invalid/Zone" }).success,
    false,
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  describeAction,
  groupQueueBySeller,
  groupUnreadable,
  planQueueApproval,
  publishBlocker,
  selectedProfiles,
} from "../src/lib/fb-import-queue.ts";

const vinted = "https://www.vinted.com/member/123-shop";
const ksl = "https://classifieds.ksl.com/search/member/55";
const items = [
  ...Array.from({ length: 66 }, (_, i) => ({
    id: `v${i}`,
    sourceProfileUrl: vinted,
    status: "needs_update",
  })),
  ...Array.from({ length: 3 }, (_, i) => ({
    id: `r${i}`,
    sourceProfileUrl: vinted,
    status: "possibly_removed",
  })),
  { id: "k1", sourceProfileUrl: ksl, status: "draft" },
  { id: "k2", sourceProfileUrl: `${ksl}/`, status: "needs_update" },
];
const base = { items, dirtyIds: new Set(), authorized: true };

test("a known sync conflict blocks another apply attempt", () => {
  assert.match(
    publishBlocker({
      ...base,
      items: [{ ...items[0], syncConflict: "Needs review" }],
      selectedIds: new Set([items[0].id]),
    }),
    /Review the Bluebird conflict/,
  );
});

test("queue groups by canonical seller profile with new/update/removed counts", () => {
  const groups = groupQueueBySeller(items, { [vinted.replace("-shop", "")]: "Vinted Shop" });
  assert.equal(groups.length, 2);
  const v = groups.find((g) => g.site === "Vinted");
  assert.equal(v.name, "Vinted Shop");
  assert.deepEqual([v.newCount, v.updateCount, v.removedCount], [0, 66, 3]);
  const k = groups.find((g) => g.site === "KSL");
  assert.deepEqual(k.itemIds, ["k1", "k2"]);
});

test("a selection across two sellers is blocked even when authorization is checked", () => {
  const selectedIds = new Set(items.map((i) => i.id));
  assert.equal(selectedProfiles(items, selectedIds).length, 2);
  assert.match(publishBlocker({ ...base, selectedIds }), /spans 2 sellers/);
});

test("approve all includes later pages and leaves rows needing review in the queue", () => {
  const city = "Boise";
  const queue = [
    ...items.map((item) => ({ ...item, city })),
    { id: "missing-city", sourceProfileUrl: vinted, status: "draft", city: " " },
    {
      id: "conflict",
      sourceProfileUrl: vinted,
      status: "needs_update",
      city,
      syncConflict: "Edited",
    },
    {
      id: "paused",
      sourceProfileUrl: "https://www.facebook.com/marketplace/profile/1/",
      status: "draft",
      city,
    },
  ];
  const plan = planQueueApproval(
    queue,
    new Set(["v0"]),
    new Set(["https://www.facebook.com/marketplace/profile/1/"]),
  );

  assert.deepEqual(plan.itemIds, [...items.slice(1, 66).map((item) => item.id), "k1", "k2"]);
  assert.equal(plan.sellerCount, 2);
  assert.equal(plan.newCount, 1);
  assert.equal(plan.updateCount, 66);
  assert.equal(plan.skippedCount, 7);
});

test("nothing selected tells the admin to pick a seller", () => {
  assert.match(publishBlocker({ ...base, selectedIds: new Set() }), /Select one seller/);
});

test("one seller with unsaved edits must save or revert first", () => {
  const selectedIds = new Set(["v0", "v1"]);
  assert.match(
    publishBlocker({ ...base, selectedIds, dirtyIds: new Set(["v1"]) }),
    /Save or revert edits on 1/,
  );
});

test("authorization must still be confirmed for a single seller", () => {
  assert.match(
    publishBlocker({ ...base, authorized: false, selectedIds: new Set(["k1"]) }),
    /authorized/,
  );
  assert.equal(publishBlocker({ ...base, selectedIds: new Set(["k1", "k2"]) }), null);
});

test("action copy directs legacy removals to separate review", () => {
  const selectedIds = new Set(items.filter((i) => i.sourceProfileUrl === vinted).map((i) => i.id));
  const text = describeAction(items, selectedIds);
  assert.equal(text, "Review removals separately on the listing");
  assert.doesNotMatch(text, /take.*offline/);
  assert.doesNotMatch(text, /republish/i);
});

test("unreadable reasons group by site/reason and unexplained rows stay 'not reported'", () => {
  const groups = groupUnreadable(
    [
      { site: "Vinted", reason: "page_timeout", count: 30 },
      { site: "Vinted", reason: "page_timeout", count: 5 },
      { site: "KSL", reason: "verification_incomplete", count: 10 },
      { site: "Evil", reason: "<script>", count: 2 },
    ],
    55,
  );
  assert.deepEqual(groups, [
    { site: "Vinted", reason: "page_timeout", count: 35 },
    { site: "KSL", reason: "verification_incomplete", count: 10 },
    { site: "All sites", reason: "not_reported", count: 8 },
    { site: "Unknown site", reason: "read_failed", count: 2 },
  ]);
});

test("a past run with only an aggregate count claims no cause", () => {
  assert.deepEqual(groupUnreadable(undefined, 55), [
    { site: "All sites", reason: "not_reported", count: 55 },
  ]);
});

test("legacy removal suggestions cannot be applied alone or mixed with updates", () => {
  for (const ids of [["r0"], ["v0", "r0"]])
    assert.match(
      publishBlocker({ ...base, selectedIds: new Set(ids) }),
      /cannot take listings offline/,
    );
  assert.equal(publishBlocker({ ...base, selectedIds: new Set(["v0"]) }), null);
});

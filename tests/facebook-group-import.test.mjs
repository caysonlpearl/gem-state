import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const context = { module: { exports: {} } };
runInNewContext(
  readFileSync(new URL("../tools/fb-import-extension/group-import.js", import.meta.url), "utf8"),
  context,
);

const { groupImportClock, groupPostTime, groupListingCandidates, selectGroupPosts } =
  context.module.exports;

const local = (value) => JSON.parse(JSON.stringify(value));

test("daily group scans follow Boise time in winter and summer", () => {
  for (const time of ["2026-12-03T15:00:00Z", "2026-07-03T14:00:00Z"]) {
    const now = groupImportClock(new Date(time));
    assert.equal(now.hour, 8);
    assert.equal(now.day, time.slice(0, 10));
  }
});

test("the first group scan uses date evidence and later scans can match prior posts", () => {
  const now = Date.parse("2026-12-03T22:30:00Z");
  const cutoff = now - 24 * 60 * 60 * 1000;
  assert.equal(groupPostTime("7\u034fm\u034f", now), now - 7 * 60 * 1000);
  assert.equal(groupPostTime("2026-12-02T13:00:00Z", now), Date.parse("2026-12-02T13:00:00Z"));
  assert.equal(groupPostTime("Loading", now), null);

  const posts = [
    { postId: "10", label: "" },
    { postId: "11", label: "1h" },
    { postId: "12", label: "" },
    { postId: "13", label: "" },
    { postId: "14", label: "3d" },
  ];
  assert.deepEqual(local(selectGroupPosts(posts, cutoff, now, []).eligible), posts.slice(0, 2));
  assert.equal(selectGroupPosts(posts, cutoff, now, ["13"]).metCheckpoint, false);
  assert.deepEqual(local(selectGroupPosts(posts, cutoff, now, ["13", "14"])), {
    eligible: posts.slice(0, 3),
    metCheckpoint: true,
  });
});

test("cross-posts become one read with verified poster candidates and opt-outs excluded", () => {
  const groups = [
    { posts: [{ author: "100", listings: ["500"] }, { listings: [] }] },
    {
      posts: [
        { author: "100", listings: ["500"] },
        { author: "101", listings: ["500"] },
        { author: "102", listings: ["601"] },
        { listings: ["602"] },
      ],
    },
  ];
  const result = groupListingCandidates(groups, new Set(["102"]));
  assert.deepEqual([...result.candidates.keys()], ["500"]);
  assert.deepEqual([...result.candidates.get("500")], ["100", "101"]);
  assert.equal(result.withoutSeller, 1);
  assert.equal(result.otherPosts, 1);
});

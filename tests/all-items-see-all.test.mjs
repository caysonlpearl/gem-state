import { landingPreviewCards } from "../src/lib/landing-card-pool.ts";
import { seasonalListingRow } from "../src/lib/seasonal-listings.ts";
import { selectDiscoveryCards } from "../src/lib/discovery-ranking.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

// Render the actual showcase in isolation: no server imports, database calls,
// or invented inventory. Both mapped row links must use the real destination.
const source = await readFile(new URL("../src/routes/browse.tsx", import.meta.url), "utf8");
const file = ts.createSourceFile(
  "browse.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const showcase = file.statements.find(
  (node) => ts.isFunctionDeclaration(node) && node.name?.text === "GeneralClassifiedShowcase",
);
assert.ok(showcase, "The All Items showcase must exist");
const compiled = ts.transpileModule(showcase.getText(file), {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
}).outputText;
const context = vm.createContext({
  selectDiscoveryCards,
  landingPreviewCards,
  seasonalListingRow,
  LISTING_PREVIEW_LIMIT: 6,
  categoryPreviewAction: "",
  inputFromSearch: (s) => s,
  useSuspenseQuery: () => ({ data: { recent: [], motors: [] } }),
  landingHomeQuery: {},
  React: { createElement: (type, props, ...children) => ({ type, props, children }) },
  Link: "Link",
  ArrowRight: "ArrowRight",
  AllCategoriesPopover: "AllCategoriesPopover",
  CategoryArtwork: "CategoryArtwork",
  CategoryListingPreview: "CategoryListingPreview",
  ListingCard: "ListingCard",
  generalCategoryHighlights: [],
});
const tree = vm.runInContext(
  `${compiled}\nGeneralClassifiedShowcase({ listings: Array.from({ length: 12 }, (_, i) => ({
    id: String(i), title: String(i), categorySlug: "general", state: "ID",
  })) })`,
  context,
);
function links(node) {
  if (Array.isArray(node)) return node.flatMap(links);
  if (!node || typeof node !== "object") return [];
  return [
    ...(node.type === "Link" ? [node] : []),
    ...links(node.props?.action),
    ...links(node.children),
  ];
}
const destinations = links(tree);
assert.equal(destinations.length, 2, "Both listing rows must expose a browse destination");

for (const [index, row] of ["Top listings", "Newest listings"].entries()) {
  test(`${row} See all preserves All Items inventory filters and opens page 1`, () => {
    const link = destinations[index];
    assert.equal(link.props.to, "/browse");
    const current = {
      allCategories: true,
      state: "ID",
      city: "Boise",
      region: "treasure-valley",
      postalCode: "83702",
      latitude: 43.615,
      longitude: -116.2023,
      radiusMiles: 50,
      q: "drill",
      priceMin: 10,
      priceMax: 500,
      condition: "used_good",
      fulfillment: "local_pickup",
      itemDetailKey: "itemType",
      itemDetailValue: "Drills",
      sort: "price_low",
      view: "list",
      page: 4,
    };
    const result = link.props.search(current);
    assert.deepEqual({ ...result }, { ...current, allCategories: undefined, page: 1 });
    assert.equal(result.category, undefined, "Do not replace imported inventory with General");
    assert.equal(current.allCategories, true, "Do not mutate the landing search");
    assert.equal(current.page, 4);

    // Preserve any explicitly selected inventory scope instead of overriding it.
    const scoped = { ...current, category: "industrial", group: "classifieds" };
    assert.deepEqual(
      { ...link.props.search(scoped) },
      { ...scoped, allCategories: undefined, page: 1 },
    );
    assert.deepEqual(
      { ...link.props.search({ allCategories: true }) },
      {
        allCategories: undefined,
        page: 1,
      },
    );
  });
}

test("the second All Items row reserves only matching seasonal listings and keeps its location", () => {
  context.useSuspenseQuery = () => ({
    data: { recent: [], seasonalThemes: ["christmas", "winter"] },
  });
  const holidayTree = vm.runInContext(
    `GeneralClassifiedShowcase({ listings: [
      { id: "gift", title: "Christmas ornament", categorySlug: "general", state: "ID" },
      { id: "book", title: "Hardcover cookbook", categorySlug: "general", state: "ID" },
      { id: "job", title: "Christmas retail help", categorySlug: "jobs", state: "ID" },
    ] })`,
    context,
  );
  const [first, second] = holidayTree.children.at(-1);
  assert.equal(first.props.title, "Top listings");
  assert.equal(first.props.listings[0].id, "book");
  assert.equal(second.props.title, "Christmas finds");
  assert.deepEqual(
    Array.from(second.props.listings, (card) => card.id),
    ["gift"],
  );
  const params = second.props.action.props.search({ allCategories: true, state: "ID" });
  assert.deepEqual(
    { ...params },
    { q: "Christmas", allCategories: undefined, state: "ID", page: 1 },
  );
});

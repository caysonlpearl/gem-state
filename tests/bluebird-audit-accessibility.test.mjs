import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

const placePageSource = await readFile(
  new URL("../src/components/classifieds/PlacePage.tsx", import.meta.url),
  "utf8",
);
const emptyStateSource = await readFile(
  new URL("../src/components/layout/BluebirdEmptyState.tsx", import.meta.url),
  "utf8",
);
const listingCardSource =
  (await readFile(
    new URL("../src/components/classifieds/ListingCard.tsx", import.meta.url),
    "utf8",
  )) +
  (await readFile(
    new URL("../src/components/classifieds/ListingCardView.tsx", import.meta.url),
    "utf8",
  ));
const homeSource = await readFile(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
const browseSource = await readFile(new URL("../src/routes/browse.tsx", import.meta.url), "utf8");
const browseResultsSource = await readFile(
  new URL("../src/components/classifieds/BrowseResultsView.tsx", import.meta.url),
  "utf8",
);

function componentSource(source, fileName, name) {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const declaration = file.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === name,
  );
  assert.ok(declaration, `${name} must exist`);
  return declaration.getText(file).replace(/^export\s+/, "");
}

function render(source, fileName, entry, globals = {}) {
  const compiled = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return vm.runInContext(
    `${compiled}\n${entry}`,
    vm.createContext({
      React: { createElement: (type, props, ...children) => ({ type, props, children }) },
      Link: "Link",
      cn: (...classes) => classes.filter(Boolean).join(" "),
      listingParam: (listing) => listing.id,
      ...globals,
    }),
  );
}

function elementsOfType(node, type) {
  if (Array.isArray(node)) return node.flatMap((child) => elementsOfType(child, type));
  if (!node || typeof node !== "object") return [];
  return [...(node.type === type ? [node] : []), ...elementsOfType(node.children, type)];
}

test("empty city/category pages keep one page h1 and use an h2 for the empty state", () => {
  assert.match(placePageSource, /<h1[^>]*>\s*\{data\.heading\}\s*<\/h1>/);
  assert.match(
    placePageSource,
    /<BluebirdEmptyState\s+headingLevel="h2"\s+title="Nothing listed here yet"/,
  );

  const component = componentSource(
    emptyStateSource,
    "BluebirdEmptyState.tsx",
    "BluebirdEmptyState",
  );
  const tree = render(
    component,
    "BluebirdEmptyState.tsx",
    'BluebirdEmptyState({ title: "Nothing listed here yet", description: "Try nearby cities.", headingLevel: "h2" })',
  );
  assert.equal(elementsOfType(tree, "h1").length, 0);
  assert.equal(elementsOfType(tree, "h2").length, 1);
});

test("other empty states retain the component's default h1", () => {
  const component = componentSource(
    emptyStateSource,
    "BluebirdEmptyState.tsx",
    "BluebirdEmptyState",
  );
  const tree = render(
    component,
    "BluebirdEmptyState.tsx",
    'BluebirdEmptyState({ title: "Unavailable" })',
  );
  assert.equal(elementsOfType(tree, "h1").length, 1);
  assert.equal(elementsOfType(tree, "h2").length, 0);
});

test("homepage empty rows use a subordinate heading while standalone empty states keep h1", () => {
  assert.match(homeSource, /function EmptyState\([\s\S]*?<BluebirdEmptyState\s+headingLevel="h2"/);
  assert.match(placePageSource, /<BluebirdEmptyState\s+headingLevel="h2"/);
  assert.match(emptyStateSource, /headingLevel = "h1"/);
});

test("browse results have a heading before cards and empty-state text stays at h2", () => {
  const browseSource = browseResultsSource;
  assert.match(
    browseSource,
    /<section\s+id="results"\s+aria-labelledby="browse-results-heading"[^>]*>\s*<h2 id="browse-results-heading" className="sr-only">\s*Search results\s*<\/h2>/,
  );
  assert.match(
    browseSource,
    /<BluebirdEmptyState\s+className="mt-5"\s+headingLevel="h2"\s+title="No listings match these filters\."/,
  );
});

test("pets and firearms stay adjacent in the compact category header without duplicate large tiles", async () => {
  const shortcuts = await readFile(
    new URL("../src/components/classifieds/HomeCategoryShortcuts.tsx", import.meta.url),
    "utf8",
  );
  assert.match(shortcuts, /"cars-trucks",\s+"recreational-vehicles",\s+"pets",\s+"firearms"/);
  assert.match(homeSource, /<HomeCategoryShortcuts/);
  assert.doesNotMatch(homeSource, /homepage-featured-categories/);
});

test("photo-only listing links expose a title-based accessible name", () => {
  assert.match(
    listingCardSource,
    /<ListingLink\s+listing=\{listing\}\s+className="block"\s+ariaLabel=\{"View listing: " \+ listingPreviewTitle\(listing\)\}\s*>\s*<ListingCardPhoto/,
  );

  const component = componentSource(listingCardSource, "ListingCard.tsx", "ListingLink");
  const link = render(
    component,
    "ListingCard.tsx",
    'ListingLink({ listing: { id: "listing-1", title: "Oak desk" }, className: "block", ariaLabel: "View listing: Oak desk", children: "photo" })',
  );
  assert.equal(link.type, "Link");
  assert.equal(link.props["aria-label"], "View listing: Oak desk");
});

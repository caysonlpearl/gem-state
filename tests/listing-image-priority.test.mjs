import { listingPreviewTitle, LISTING_PREVIEW_LIMIT } from "../src/lib/listing-preview.ts";
import { generalClassifiedRows, varietyOf } from "../src/lib/classified-overview.ts";
import { seasonalListingRow } from "../src/lib/seasonal-listings.ts";
import { selectDiscoveryCards } from "../src/lib/discovery-ranking.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import { retailSavings } from "../src/lib/retail-savings.ts";
import {
  homepageListingImage,
  listingCardImageFallbackUrl,
  listingCardImageUrl,
} from "../src/lib/listing-card-image.ts";
import { renderToStaticMarkup } from "react-dom/server";

const homeSource = await readFile(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
const browseSource = await readFile(new URL("../src/routes/browse.tsx", import.meta.url), "utf8");
const resultsSource = await readFile(
  new URL("../src/components/classifieds/BrowseResultsView.tsx", import.meta.url),
  "utf8",
);
const cardSource = await readFile(
  new URL("../src/components/classifieds/ListingCardView.tsx", import.meta.url),
  "utf8",
);
const placePageSource = await readFile(
  new URL("../src/components/classifieds/PlacePage.tsx", import.meta.url),
  "utf8",
);

function componentSource(source, fileName, names) {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  return names
    .map((name) => {
      const declaration = file.statements.find(
        (node) => ts.isFunctionDeclaration(node) && node.name?.text === name,
      );
      assert.ok(declaration, `${name} must exist`);
      return declaration.getText(file);
    })
    .join("\n");
}

function render(source, fileName, entry, globals = {}) {
  const compiled = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const context = vm.createContext({
    React: { createElement: (type, props, ...children) => ({ type, props, children }) },
    selectDiscoveryCards,
    generalClassifiedRows,
    varietyOf,
    useSuspenseQuery: () => ({ data: { recent: [], motors: [] } }),
    landingHomeQuery: {},
    landingPreviewCards: (cards) => cards,
    seasonalListingRow,
    LISTING_PREVIEW_LIMIT,
    categoryPreviewAction: "",
    inputFromSearch: (s) => s,
    ListingCard: "ListingCard",
    Link: "Link",
    ArrowRight: "ArrowRight",
    MarketplaceListingSection: "MarketplaceListingSection",
    ListingPreviewRail: "ListingPreviewRail",
    CategoryListingPreview: "CategoryListingPreview",
    AllCategoriesPopover: "AllCategoriesPopover",
    CategoryArtwork: "CategoryArtwork",
    generalCategoryHighlights: [],
    mixPetSpecies: (listings) => [...listings],
    ...globals,
  });
  return vm.runInContext(`${compiled}\n${entry}`, context);
}

function elementsOfType(node, type) {
  if (Array.isArray(node)) return node.flatMap((child) => elementsOfType(child, type));
  if (!node || typeof node !== "object") return [];
  return [...(node.type === type ? [node] : []), ...elementsOfType(node.children, type)];
}

const listings = Array.from({ length: 6 }, (_, index) => ({
  id: `listing-${index}`,
  title: `Listing ${index}`,
}));

test("homepage and results grids prioritize only their first listing card", () => {
  assert.match(
    homeSource,
    /items=\{leadMotors\}\s+renderCard=\{\(listing, index\) => \([\s\S]*?<ListingCard listing=\{listing\} priority=\{prioritizePhoto && index === 0\}/,
  );
  assert.match(
    resultsSource,
    /shownListings\.map\(\(listing, index\) => \([\s\S]*?renderListing\(listing, index, "grid"\)/,
  );
});

test("website result adapter keeps only the first card high priority", () => {
  assert.match(browseSource, /ListingCard listing=\{listing\} priority=\{index === 0\}/);
});

function previewCards(tree) {
  return elementsOfType(tree, "CategoryListingPreview").flatMap(({ props }) => {
    const section = render(
      componentSource(browseSource, "browse.tsx", ["CategoryListingPreview"]),
      "browse.tsx",
      "CategoryListingPreview(props)",
      { props },
    );
    const [rail] = elementsOfType(section, "ListingPreviewRail");
    return rail ? rail.props.items.map(rail.props.renderCard) : [];
  });
}

test("All Items prioritizes its first Top listings card and leaves the rest lazy", () => {
  const tree = render(
    componentSource(browseSource, "browse.tsx", ["GeneralClassifiedShowcaseView"]),
    "browse.tsx",
    `GeneralClassifiedShowcaseView({ listingRows: generalClassifiedRows(null, ${JSON.stringify(listings)}, {}) })`,
  );
  const priorities = previewCards(tree).map((card) => card.props.priority);
  assert.deepEqual(priorities, [true, false, false, false, false, false]);
});

test("category landing and Pets listing showcases prioritize one card in a full preview rail", () => {
  const showcaseSource = componentSource(browseSource, "browse.tsx", ["LandingListingsShowcase"]);
  const tree = render(
    showcaseSource,
    "browse.tsx",
    `LandingListingsShowcase({ title: "Latest pet listings", action: "Browse all pets", browseSearch: { category: "pets" }, listings: ${JSON.stringify(listings)} })`,
  );
  const priorities = previewCards(tree).map((card) => card.props.priority);
  assert.deepEqual(priorities, [true, false, false, false, false, false]);
  assert.match(
    browseSource,
    /pets && petLanding && [\s\S]*?PetLandingListings search=\{search\} listings=\{result\.listings\}/,
  );
});

test("city and category inventory pages prioritize only the first card in the first visible group", () => {
  assert.match(
    placePageSource,
    /group\.listings\.map\(\(listing, index\) => \([\s\S]*?priority=\{groupIndex === 0 && index === 0\}/,
  );
  assert.match(
    placePageSource,
    /data\.listings\.map\(\(listing, index\) => \([\s\S]*?priority=\{index === 0\}/,
  );
  assert.doesNotMatch(placePageSource, /priority=\{[^}]*index < 2/);
});

test("other homepage showcase sections do not add extra eager cards", () => {
  const source = componentSource(browseSource, "browse.tsx", ["HomepageShowcaseRows"]);
  assert.doesNotMatch(source, /priority=/);
});

test("listing images stay lazy by default and only opt-in images get high fetch priority", () => {
  assert.match(cardSource, /loading=\{priority \? "eager" : "lazy"\}/);
  assert.match(cardSource, /fetchPriority=\{priority \? "high" : undefined\}/);
  assert.match(
    cardSource,
    /<LogoPhoto listing=\{listing\} logoUrl=\{logoUrl\} ratio=\{ratio\} priority=\{priority\} \/>/,
  );
});

test("prioritized employer logos render eagerly and retain lazy loading otherwise", () => {
  const logoImage = componentSource(cardSource, "ListingCard.tsx", ["LogoImage"]);
  const compiled = ts.transpileModule(logoImage.replace(/^function /, "function "), {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const LogoImage = vm.runInNewContext(`${compiled}\nLogoImage`, {
    React,
    useRef: React.useRef,
    useEffect: React.useEffect,
  });

  const prioritized = renderToStaticMarkup(
    React.createElement(LogoImage, {
      src: "/logo.svg",
      className: "logo",
      onMissing() {},
      priority: true,
    }),
  );
  const following = renderToStaticMarkup(
    React.createElement(LogoImage, { src: "/logo.svg", className: "logo", onMissing() {} }),
  );
  assert.match(prioritized, /loading="eager"/);
  assert.match(prioritized, /fetchPriority="high"|fetchpriority="high"/i);
  assert.match(following, /loading="lazy"/);
  assert.doesNotMatch(following, /fetchPriority="high"|fetchpriority="high"/i);
});

test("the rendered listing photo emits eager/high only for the first visible fixture", () => {
  const photo = componentSource(cardSource, "ListingCard.tsx", ["ListingCardPhoto"]);
  const compiled = ts.transpileModule(photo.replace(/^export\s+/, ""), {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  let failure;
  let onHomepage = false;
  const ListingCardPhoto = vm.runInNewContext(`${compiled}\nListingCardPhoto`, {
    React,
    useContext: () => onHomepage,
    HomepageCardPhotos: null,
    homepageListingImage,
    useRef: () => ({ current: null }),
    useState: () => [failure, (next) => (failure = next)],
    useEffect: () => {},
    useCallback: (fn) => fn,
    retailSavings,
    listingLogoUrl: () => undefined,
    listingCardImageUrl,
    listingCardImageFallbackUrl,
    listingPreviewTitle,
    PhotoImage: "img", // Card priority/recovery contract; wrapper states have browser coverage.
    LogoPhoto: "LogoPhoto",
    PlaceholderPhoto: "PlaceholderPhoto",
  });
  const fixture = {
    id: "synthetic-sofa",
    title: "Mid-century blue sofa",
    imageUrl: "/tests/fixtures/bluebird-sofa.svg",
  };

  const firstImage = renderToStaticMarkup(
    React.createElement(ListingCardPhoto, { listing: fixture, priority: true }),
  );
  const followingImage = renderToStaticMarkup(
    React.createElement(ListingCardPhoto, { listing: { ...fixture, id: "synthetic-dog" } }),
  );

  const original = "https://images.craigslist.org/00x0x_accRZPM5AdB_0CI0t2_1200x900.jpg";
  const listing = { ...fixture, imageUrl: original };
  ListingCardPhoto({ listing }).props.children[0].props.onError();
  const retry = ListingCardPhoto({ listing }).props.children[0];
  assert.equal(retry.props.src, original);
  retry.props.onError();
  assert.equal(ListingCardPhoto({ listing }).type, "PlaceholderPhoto", "retry only once");
  const local = ListingCardPhoto({ listing: fixture }).props.children[0];
  local.props.onError();
  assert.equal(ListingCardPhoto({ listing: fixture }).type, "PlaceholderPhoto");

  onHomepage = true;
  const partner = {
    ...fixture,
    id: "openwebninja-113847999",
    imageUrl: "https://ssl.cdn-redfin.com/photo/240/bigphoto/548/26-11548_0.jpg",
  };
  const card = ListingCardPhoto({ listing: partner, priority: true }).props.children[0];
  assert.equal(
    card.props.src,
    "https://ssl.cdn-redfin.com/photo/240/mbphoto/548/genMid.26-11548_0.jpg",
  );
  card.props.onError();
  const originalPhoto = ListingCardPhoto({ listing: partner, priority: true }).props.children[0];
  assert.equal(originalPhoto.props.src, partner.imageUrl);
  originalPhoto.props.onError();
  assert.equal(ListingCardPhoto({ listing: partner, priority: true }).type, "PlaceholderPhoto");

  const photoPath = "/media/listings/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee/0";
  const revision = `rev=${"b".repeat(64)}`;
  const native = { ...fixture, imageUrl: `${photoPath}?size=card&${revision}` };
  const nativeProps = { listing: native, priority: true };
  const nativePhoto = ListingCardPhoto(nativeProps).props.children[0];
  assert.equal(nativePhoto.props.src, `${native.imageUrl}&delivery=direct`);
  nativePhoto.props.onError();
  assert.equal(failure.phase, "waiting");
  failure = { ...failure, phase: "retry" };
  const nativeOriginal = ListingCardPhoto(nativeProps).props.children[0];
  assert.equal(nativeOriginal.props.src, `${photoPath}?${revision}`);
  nativeOriginal.props.onError();
  assert.equal(ListingCardPhoto(nativeProps).type, "PlaceholderPhoto");

  assert.match(firstImage, /loading="eager"/);
  assert.match(firstImage, /fetchPriority="high"|fetchpriority="high"/i);
  assert.match(followingImage, /loading="lazy"/);
  assert.doesNotMatch(followingImage, /fetchPriority="high"|fetchpriority="high"/i);
});

test("a removed photo becomes a fallback even when its failure preceded hydration", () => {
  const photo = componentSource(cardSource, "ListingCard.tsx", ["ListingCardPhoto"]);
  const compiled = ts.transpileModule(photo.replace(/^export\s+/, ""), {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  let failed = null;
  const effects = [];
  const image = { complete: true, naturalWidth: 0, dataset: {} };
  const Photo = vm.runInNewContext(`${compiled}\nListingCardPhoto`, {
    React,
    useContext: () => false,
    HomepageCardPhotos: null,
    listingCardImageUrl,
    listingCardImageFallbackUrl,
    retailSavings,
    listingLogoUrl: () => undefined,
    useRef: () => ({ current: image }),
    useState: () => [
      failed,
      (value) => {
        failed = value;
      },
    ],
    useEffect: (fn) => effects.push(fn),
    useCallback: (fn) => fn,
    PlaceholderPhoto: "PlaceholderPhoto",
    LogoPhoto: "LogoPhoto",
    listingPreviewTitle,
    PhotoImage: "img",
  });
  const listing = { title: "Vehicle", imageUrl: "https://example.com/removed.jpg" };
  assert.equal(Photo({ listing }).type, "div");
  effects.pop()();
  assert.equal(Photo({ listing }).type, "PlaceholderPhoto");
  const changed = { ...listing, imageUrl: "https://example.com/replaced.jpg" };
  assert.equal(Photo({ listing: changed }).type, "div", "a replacement photo is retried");
});

test("photo skeletons do not hide server-rendered listing photos before hydration", async () => {
  const source = await readFile(
    new URL("../src/components/marketplace/PhotoImage.tsx", import.meta.url),
    "utf8",
  );
  const body = source
    .replace(/^import[^;]+;\s*/gm, "")
    .replace(/export const PhotoImage/, "const PhotoImage");
  const compiled = ts.transpileModule(body, {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const PhotoImage = vm.runInNewContext(`${compiled}\nPhotoImage`, {
    React,
    forwardRef: React.forwardRef,
    useCallback: React.useCallback,
    useEffect: React.useEffect,
    useState: React.useState,
    ImageBroken: () => null,
  });
  const markup = renderToStaticMarkup(
    React.createElement(PhotoImage, {
      src: "/listing-photo.jpg",
      alt: "Listing photo",
      loading: "eager",
      fetchPriority: "high",
      className: "h-full w-full object-cover",
    }),
  );
  const image = markup.match(/<img[^>]+>/)?.[0];
  assert.ok(image);
  assert.match(image, /opacity-100/);
  assert.doesNotMatch(image, /opacity-0(?:[\s"])/);
  assert.match(image, /class="relative /);
  assert.match(image, /loading="eager"/);
});

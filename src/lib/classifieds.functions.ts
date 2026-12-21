import {
  matchesRvSpecs,
  rvCatalogOptions,
  rvMakeKey,
  rvSpecFilters,
  type RvCatalogOption,
} from "../config/recreational-vehicles.ts";
import {
  isPowersportsCategory,
  matchesPowersportsDetails,
  powersportsCatalogOptions,
  type PowersportsCatalogOption,
} from "@/config/powersports";
import { vehicleForRpc } from "./classified-listing-rpc";
import {
  type ClassifiedBrowseInput,
  conditionValues,
  text,
  filterValues,
  normalizeClassifiedBrowseInput,
} from "./classified-browse-contract";
import { mobileWriteId } from "./mobile-write";
import { homeRecommendationRows } from "./home-shopping.ts";
import { discoverySellerToken } from "./discovery-ranking.ts";
import { mixMobileSaleFeed, mobileSaleScope, mobileSaleItem } from "./mobile-sale-feed.ts";
import { matchesLandingCard } from "./landing-card-pool.ts";
import { rerankHumanBestMatch } from "./best-match-human-model.ts";
import { bestMatchCategories, rankBestMatch, supportsBestMatch } from "./best-match.ts";
import {
  bestMatchEnabled,
  bestMatchHumanModel,
  bestMatchStructuredFilter,
  bestMatchTextFilter,
} from "./best-match.server";
import { mixPetSpecies } from "./pet-mix.ts";
import { getPhotoStorageModule } from "./photo-storage-access";
import { nativeListingCoverUrl } from "./listing-card-image";
import { listingCoverRevision } from "./listing-cover-revision.server";
import { selectLandingCoverage } from "./landing-coverage";
import { withCatalogReadDeadline } from "./catalog-read-deadline";
import type { RetailComparison } from "./retail-comparison";
import { isOrdinaryRetailProduct, type RetailProduct } from "./retail-product";
import { LISTING_PREVIEW_LIMIT, listingPreviewCards } from "./listing-preview.ts";
import { listingCardSummary, type ListingCardSummary } from "./listing-card-summary";
/* eslint-disable @typescript-eslint/no-explicit-any -- the generated client types lag the classified listing RPC additions */
import { originalListingFor, type OriginalListing } from "./import-original-listing";
import { createServerFn } from "@tanstack/react-start";

import { publicServerClient } from "./supabase-public.server";
import {
  classifiedCategories,
  classifiedCitiesWithinRadius,
  isRecreationalVehicleCategory,
  recreationalVehicleSlugs,
  hasClassifiedRadiusCenter,
  isWithinClassifiedRadius,
} from "@/config/classifieds";
import { normalizePetSpecies, normalizePetSubcategory } from "@/config/pets";
import { normalizeClassifiedItemDetails } from "@/config/classified-item-fields";
import { regionOfListing } from "@/lib/market-stats";
import { formatClassifiedPrice } from "@/lib/classifieds-display";
import {
  mockClassifiedListings,
  mockVehicleListings,
  homeCommunities,
  type ClassifiedFloorplan,
  type ClassifiedHomeDetails,
  type ClassifiedJobDetails,
  type ClassifiedPetDetails,
  type ClassifiedServiceDetails,
} from "@/config/classified-mocks";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  classifiedListingSchema,
  type ClassifiedListingInput,
} from "@/lib/classified-listing-contracts";
import { comparableJobPay, isInvertedRange, matchesLeaseLength } from "@/lib/classifieds-query";
import {
  commercialTruckFields,
  industrialVehicleFields,
  industrialVehicleTitlePatterns,
  isCommercialTruck,
  isIndustrialVehicleListing,
} from "@/config/commercial-trucks";
import type { MarketCheckListing } from "./marketcheck-contract";
import { CLASSIFIEDS_MERGE_READ_LIMIT, CLASSIFIEDS_PAGE_SIZE } from "./classifieds-pagination";

// Preview fixtures remain in source for regression coverage, but they must not
// appear in the public marketplace once Bluebird is preparing for launch.
const SHOW_PUBLIC_PREVIEW_FIXTURES = false;

/**
 * Public read layer for individual classified listings.
 *
 * Every classified is one seller listing (`asks` row) with its own private
 * product/variant adapter plus a `classified_listing_details` record. Nothing
 * here pools sellers together: one row in, one listing out. Reads go through
 * the anon publishable client so row-level security decides what is visible —
 * only approved, active, non-demo listings on published products.
 */

export type ClassifiedVehicle = {
  year: number | null;
  make: string | null;
  model: string | null;
  trim: string | null;
  mileage: number | null;
  bodyStyle: string | null;
  transmission: string | null;
  drivetrain: string | null;
  fuelType: string | null;
  exteriorColor: string | null;
  titleStatus: string | null;
  vin: string | null;
};

export type ClassifiedPet = ClassifiedPetDetails;

export type ClassifiedCard = {
  id: string;
  title: string;
  /** Opaque grouping token for seller-balanced discovery; never a login identifier. */
  discoverySellerKey?: string;
  externalJob?: { source: "Adzuna"; url: string; logoUrl?: string; employerSince?: string };
  externalMerchandise?: {
    source: "Guns.com";
    buyUrl: string;
    productKey?: string;
    sku: string;
    brand: string;
    department: string;
    category: string;
    subcategory: string;
    retailPriceCents: number;
    variants: string;
    refreshedAt: string;
  };
  /** Provider homes: shown with attribution, never stored or sold here. */
  /** A local business from the services directory (not a member's listing). */
  directory?: {
    source: "Foursquare";
    claimed: boolean;
    logoUrl: string | null;
    phone: string | null;
    website: string | null;
    email: string | null;
    trades: string[];
    rating: number | null;
    reviewCount: number | null;
    googleUrl: string | null;
    hours: { day: string; hours: string }[];
    verifiedAt?: string | null;
    address?: string | null;
  };
  externalHome?: {
    source: "Mashvisor" | "OpenWeb Ninja";
    sourceUrl?: string | null;
    /** Inventory-cache validity, never a source publication timestamp. */
    cacheExpiresAt?: string;
    address?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    schools?: string[];
    listedBy?: {
      agentName: string | null;
      agentPhone: string | null;
      brokerName: string | null;
      brokerPhone: string | null;
      mlsName: string | null;
    } | null;
  };
  /** Provider vehicles are merged into the ordinary motors result set. */
  externalVehicle?: MarketCheckListing;
  /** Adoptable pets from RescueGroups.org; "Adopt" opens the rescue's page. */
  externalPet?: {
    sourceUrl: string | null;
    orgName: string | null;
    orgPhone: string | null;
    orgEmail: string | null;
    size: string | null;
  };
  productId: string;
  productSlug: string;
  priceCents: number;
  priceOnRequest?: boolean;
  currency: string;
  city: string;
  state: string;
  region: string;
  postalCode?: string | null;
  categorySlug: string | null;
  categoryName: string | null;
  condition: string;
  fulfillmentMode: string;
  createdAt: string;
  isFeatured: boolean;
  imageUrl: string | null;
  vehicle: ClassifiedVehicle | null;
  pet?: ClassifiedPet | null;
  home?: ClassifiedHomeDetails | null;
  job?: ClassifiedJobDetails | null;
  service?: ClassifiedServiceDetails | null;
  isMock?: boolean;
  listingNumber?: string;
  vehiclePricing?: { msrpCents?: number | null; referencePriceCents?: number | null };
  itemDetails?: Record<string, string>;
  dealer?: {
    displayName: string;
    slug: string;
    logoUrl: string | null;
    city: string | null;
    state: string | null;
    website?: string | null;
    address?: string | null;
    postalCode?: string | null;
  } | null;
};

export type ClassifiedDetail = ClassifiedCard & {
  retailComparison?: RetailComparison;
  retailProduct?: RetailProduct;
  catalogBrand?: string;
  description: string | null;
  postalCode: string | null;
  expiresAt: string | null;
  sellerNote: string | null;
  variantId: string;
  seller: {
    userId?: string;
    slug: string;
    displayName: string;
    bio: string | null;
    avatarUrl: string | null;
    payoutVerified: boolean;
    managedByBluebird?: boolean;
    ratingAverage: number | null;
    reviewCount: number;
    contactPhone?: string | null;
    contactTextPhone?: string | null;
    contactEmail?: string | null;
    allowInternalMessages?: boolean;
    memberSince?: number;
    sellerType?: string;
  } | null;
  images: { url: string; alt: string }[];
  /** Metadata-only choice from the existing partner gallery; never changes its order. */
  shareImageUrl?: string;
  communityListings?: ClassifiedCard[] | undefined;
  communityFloorplans?: ClassifiedFloorplan[] | undefined;
  employerListings?: ClassifiedCard[] | undefined;
  /** Set when the listing has sold or expired and its page is being kept up for a while. */
  ended?: { reason: "sold" | "expired"; endedAt: string } | undefined;
  /** Imported from Vinted or Whatnot: buying and messaging happen there. */
  originalListing?: OriginalListing | undefined;
};

export type ClassifiedBrowseResult = {
  /** A failed source read is not evidence that matching inventory is empty. */
  incomplete?: boolean;
  listings: ClassifiedCard[];
  total: number;
  page: number;
  pageSize: number;
  /** A bounded in-memory search omitted native rows; totals cover the pageable window only. */
  limitedResults?: boolean;
  bestMatchAvailable?: boolean;
  bestMatchModel?: string;
  powersportsCatalog?: PowersportsCatalogOption[];
  rvCatalog?: RvCatalogOption[];
};

export type ClassifiedCategoryOption = {
  id: string;
  slug: string;
  name: string;
};

export type ClassifiedListingReportInput = {
  listingId: string;
  reason: string;
  details?: string | null;
};

/** Members can report a public listing once; moderation staff review the queue. */
export const reportClassifiedListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: ClassifiedListingReportInput) => {
    const listingId = String(input.listingId ?? "").trim();
    const reason = String(input.reason ?? "").trim();
    const details = input.details == null ? null : String(input.details).trim();
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        listingId,
      ) &&
      !/^(?:adzuna|avantlink)-\d{1,20}$/.test(listingId) &&
      !/^(?:marketcheck-(?:dealer|fsbo)-[A-Za-z0-9._:-]{1,160}|dealerfeed-[0-9a-f-]{36}|fsq-[0-9a-f]{24})$/.test(
        listingId,
      )
    ) {
      throw new Error("Listing not found.");
    }
    if (reason.length < 2 || reason.length > 80) throw new Error("Choose a report reason.");
    if (details && details.length > 500) throw new Error("Keep the details under 500 characters.");
    return { listingId, reason, details: details || null };
  })
  .handler(async ({ data, context }) => {
    const client = context.supabase as any;
    if (
      data.listingId.startsWith("adzuna-") ||
      data.listingId.startsWith("fsq-") ||
      data.listingId.startsWith("avantlink-")
    ) {
      const exists = data.listingId.startsWith("avantlink-")
        ? await (await import("./avantlink-listings.server")).merchandiseDetail(data.listingId)
        : data.listingId.startsWith("fsq-")
          ? await (await import("./service-directory.server")).directoryDetail(data.listingId)
          : await (await import("./adzuna-listings.server")).adzunaDetail(data.listingId);
      if (!exists) throw new Error("That listing is no longer available.");
      const { error } = await client.from("partner_job_reports").insert({
        listing_id: data.listingId,
        reporter_id: context.userId,
        reason: data.reason,
        details: data.details,
      });
      if (error?.code === "23505") return { alreadyReported: true as const };
      if (error) throw new Error(error.message);
      return { alreadyReported: false as const };
    }
    if (data.listingId.startsWith("marketcheck-") || data.listingId.startsWith("dealerfeed-")) {
      const exists = data.listingId.startsWith("dealerfeed-")
        ? await (await import("./dealer-feed.server")).dealerFeedDetail(data.listingId)
        : await (await import("./marketcheck.server")).marketCheckDetail(data.listingId);
      if (!exists) throw new Error("That listing is no longer available.");
      const { error } = await client.from("partner_vehicle_reports").insert({
        listing_id: data.listingId,
        reporter_id: context.userId,
        reason: data.reason,
        details: data.details,
      });
      if (error?.code === "23505") return { alreadyReported: true as const };
      if (error) throw new Error(error.message);
      return { alreadyReported: false as const };
    }
    const { data: listing, error: listingError } = await client
      .from("asks")
      .select("id")
      .eq("id", data.listingId)
      .eq("status", "active")
      .eq("is_demo", false)
      .not("approved_at", "is", null)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (listingError) throw new Error(listingError.message);
    if (!listing) throw new Error("That listing is no longer available.");

    const { error } = await client.from("classified_listing_reports").insert({
      listing_id: data.listingId,
      reporter_id: context.userId,
      reason: data.reason,
      details: data.details,
    });
    if (error?.code === "23505") return { alreadyReported: true as const };
    if (error) throw new Error(error.message);
    return { alreadyReported: false as const };
  });

export type AdminClassifiedReport = {
  id: string;
  listingId: string;
  reason: string;
  details: string | null;
  status: string;
  createdAt: string;
  resolvedAt: string | null;
};

const PARTNER_REPORT_PREFIX = "partner:";
const PARTNER_VEHICLE_REPORT_PREFIX = "partner-vehicle:";

export const getAdminClassifiedReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ isAdmin: boolean; reports: AdminClassifiedReport[] }> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error(roleError.message);
    if (!isAdmin) return { isAdmin: false, reports: [] };
    const client = context.supabase as any;
    const { data, error } = await client
      .from("classified_listing_reports")
      .select("id,listing_id,reason,details,status,created_at")
      .in("status", ["open", "under_review"])
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    // Partner (Adzuna) job reports share the queue; their ids carry a prefix
    // so resolving one goes to the right table.
    const { data: partner } = await client
      .from("partner_job_reports")
      .select("id,listing_id,reason,details,status,created_at")
      .in("status", ["open", "under_review"])
      .order("created_at", { ascending: false });
    const { data: partnerVehicles } = await client
      .from("partner_vehicle_reports")
      .select("id,listing_id,reason,details,status,created_at,resolved_at")
      .in("status", ["open", "under_review"])
      .order("created_at", { ascending: false });
    const toReport = (row: any, idPrefix: string): AdminClassifiedReport => ({
      id: `${idPrefix}${row.id}`,
      listingId: row.listing_id,
      reason: row.reason,
      details: row.details ?? null,
      status: row.status,
      createdAt: row.created_at,
      resolvedAt: row.resolved_at ?? null,
    });
    return {
      isAdmin: true,
      reports: [
        ...(data ?? []).map((row: any) => toReport(row, "")),
        ...(partner ?? []).map((row: any) => toReport(row, PARTNER_REPORT_PREFIX)),
        ...(partnerVehicles ?? []).map((row: any) => toReport(row, PARTNER_VEHICLE_REPORT_PREFIX)),
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  });

export const resolveAdminClassifiedReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      reportId: string;
      action: "assign" | "reviewed" | "dismissed";
      note?: string | null;
    }) => {
      if (input.action !== "assign" && input.action !== "reviewed" && input.action !== "dismissed")
        throw new Error("Choose a report resolution.");
      const note = input.note == null ? null : String(input.note).trim();
      if (note && note.length > 1000) throw new Error("Keep the note under 1,000 characters.");
      return { reportId: String(input.reportId), action: input.action, note: note || null };
    },
  )
  .handler(async ({ data, context }) => {
    if (data.reportId.startsWith(PARTNER_VEHICLE_REPORT_PREFIX)) {
      const resolved = data.action !== "assign";
      const { error } = await (context.supabase as any)
        .from("partner_vehicle_reports")
        .update({
          status: resolved ? data.action : "under_review",
          resolved_at: resolved ? new Date().toISOString() : null,
          resolved_by: resolved ? context.userId : null,
        })
        .eq("id", data.reportId.slice(PARTNER_VEHICLE_REPORT_PREFIX.length));
      if (error) throw new Error(error.message);
      return { ok: true as const };
    }
    if (data.reportId.startsWith(PARTNER_REPORT_PREFIX)) {
      // RLS limits these updates to admins.
      const resolved = data.action !== "assign";
      const { data: updated, error } = await (context.supabase as any)
        .from("partner_job_reports")
        .update({
          status: resolved ? data.action : "under_review",
          resolved_at: resolved ? new Date().toISOString() : null,
          resolved_by: resolved ? context.userId : null,
        })
        .eq("id", data.reportId.slice(PARTNER_REPORT_PREFIX.length))
        .select("id, listing_id");
      if (error) throw new Error(error.message);
      if (!updated?.length) throw new Error("Listing report not found");
      // Removing a reported directory business hides it from Services.
      const listingId = String(updated[0].listing_id ?? "");
      if (data.action === "reviewed" && listingId.startsWith("avantlink-")) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await (supabaseAdmin as any)
          .from("avantlink_merchandise")
          .update({ active: false })
          .eq("id", listingId.slice("avantlink-".length));
      }
      if (data.action === "reviewed" && listingId.startsWith("fsq-")) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await (supabaseAdmin as any)
          .from("service_directory")
          .update({ hidden: true, updated_at: new Date().toISOString() })
          .eq("id", listingId);
      }
      return { ok: true as const };
    }
    const { error } = await (context.supabase as any).rpc(
      "admin_update_classified_listing_report",
      {
        _report_id: data.reportId,
        _action: data.action,
        _note: data.note,
      },
    );
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const getClassifiedCategoryOptions = createServerFn({ method: "GET" }).handler(
  async (): Promise<ClassifiedCategoryOption[]> => {
    const client = publicServerClient();
    const slugs = classifiedCategories.map((category) => category.slug);
    const { data, error } = await client
      .from("categories")
      .select("id, slug, name")
      .in("slug", slugs)
      .order("position");
    if (error) throw new Error(error.message);
    return (data ?? []) as ClassifiedCategoryOption[];
  },
);

export type AdminClassifiedRow = {
  id: string;
  title: string;
  description: string;
  priceCents: number;
  condition: string;
  categoryName: string;
  city: string;
  state: string;
  region: string;
  fulfillmentMode: string;
  itemDetails: Record<string, string>;
  sellerDisplayName: string;
  sellerHandle: string;
  sellerNote: string | null;
  vehicle: ClassifiedVehicle | null;
  pet?: ClassifiedPet | null;
  listingImageUrls: string[];
  evidenceImageUrls: string[];
  createdAt: string;
};

/** Admin-only queue for the actual classified listings awaiting moderation. */
export const getAdminClassifiedQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error(roleError.message);
    if (!isAdmin) return { isAdmin: false, listings: [] as AdminClassifiedRow[] };
    // Pending asks are private to their seller under ordinary account policies.
    // Scope privileged projections to the IDs returned by the guarded queue.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const client = supabaseAdmin as any;

    const { data: rawRows, error: queueError } =
      await context.supabase.rpc("admin_ask_review_queue");
    if (queueError) throw new Error(queueError.message);
    const rows = (rawRows ?? []) as Array<{
      ask_id: string;
      product_name: string;
      price_cents: number;
      item_condition: string;
      seller_display_name: string;
      seller_handle: string;
      seller_note: string | null;
      listing_media_paths: string[] | null;
      evidence_paths: string[] | null;
      created_at: string;
    }>;
    if (rows.length === 0) return { isAdmin: true, listings: [] as AdminClassifiedRow[] };

    const listingIds = rows.map((row) => row.ask_id);
    const { data: detailRows, error: detailsError } = await client
      .from("classified_listing_details")
      .select(
        "listing_id,region,city,state,fulfillment_mode,item_details,vehicle_make,vehicle_model,vehicle_year,vehicle_trim,vehicle_mileage,vehicle_body_style,vehicle_transmission,vehicle_drivetrain,vehicle_fuel_type,vehicle_exterior_color,vehicle_title_status,vin,pet_subcategory,pet_species,pet_breed,pet_name,pet_age,pet_sex,pet_placement_type,pet_offered_by,pet_hypoallergenic,pet_vaccinated,pet_spayed_neutered,pet_microchipped,pet_records_available,pet_good_with_kids,pet_good_with_dogs,pet_good_with_cats,pet_indoor_outdoor,pet_special_needs,pet_breeding_terms,asks!inner(products!inner(categories(name,slug)))",
      )
      .in("listing_id", listingIds);
    if (detailsError) throw new Error(detailsError.message);

    const detailsByListing = new Map(
      ((detailRows ?? []) as Array<Record<string, unknown>>).map((row) => [
        String(row["listing_id"]),
        row,
      ]),
    );
    const { data: productRows, error: productError } = await client
      .from("asks")
      .select("id,products(description)")
      .in("id", listingIds);
    if (productError) throw new Error(productError.message);
    const descriptionByListing = new Map<string, string>(
      (productRows ?? []).map(
        (row: any) => [String(row.id), String(row.products?.description ?? "")] as const,
      ),
    );
    const listings = await Promise.all(
      rows.map(async (row) => {
        const details = detailsByListing.get(row.ask_id);
        if (!details) return null;
        const category = details["asks"] as {
          products?: { categories?: { name?: string; slug?: string } };
        } | null;
        return {
          id: row.ask_id,
          title: row.product_name,
          description: descriptionByListing.get(row.ask_id) ?? "",
          priceCents: Number(row.price_cents),
          condition: row.item_condition,
          categoryName: category?.products?.categories?.name ?? "Classified",
          city: String(details["city"] ?? ""),
          state: String(details["state"] ?? "ID").toUpperCase(),
          region: String(details["region"] ?? ""),
          fulfillmentMode: String(details["fulfillment_mode"] ?? ""),
          itemDetails: normalizeClassifiedItemDetails(
            String(
              (category?.products?.categories as { slug?: string } | undefined)?.slug ?? "general",
            ),
            (details["item_details"] as Record<string, unknown> | null) ?? {},
          ),
          sellerDisplayName: row.seller_display_name,
          sellerHandle: row.seller_handle,
          sellerNote: row.seller_note,
          vehicle: vehicleOf(details),
          pet: petOf(details),
          listingImageUrls: await signedAdminUrls("listing-media", row.listing_media_paths),
          evidenceImageUrls: await signedAdminUrls("ask-evidence", row.evidence_paths),
          createdAt: row.created_at,
        } satisfies AdminClassifiedRow;
      }),
    );

    return {
      isAdmin: true,
      listings: listings.filter(Boolean) as AdminClassifiedRow[],
    };
  });

export type CreateClassifiedListingInput = ClassifiedListingInput & {
  requestId?: string;
  parcelLengthIn?: number | null;
  parcelWidthIn?: number | null;
  parcelHeightIn?: number | null;
  parcelWeightLb?: number | null;
  evidencePaths: string[];
  publicMediaPaths: string[];
};

export const createClassifiedListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: CreateClassifiedListingInput): CreateClassifiedListingInput => {
    const parsed = classifiedListingSchema.parse(input);
    const positive = (value: number | null | undefined) =>
      value == null || (Number.isFinite(value) && value > 0) ? (value ?? null) : null;
    const evidencePaths = (input.evidencePaths ?? []).filter(Boolean).slice(0, 8);
    const publicMediaPaths = (input.publicMediaPaths ?? []).filter(Boolean).slice(0, 8);
    if (evidencePaths.length === 0 || publicMediaPaths.length === 0)
      throw new Error("Add at least one exact-item photo.");
    return {
      ...parsed,
      requestId: mobileWriteId(input.requestId),
      state: parsed.state.toUpperCase(),
      evidencePaths,
      publicMediaPaths,
      parcelLengthIn: positive(input.parcelLengthIn),
      parcelWidthIn: positive(input.parcelWidthIn),
      parcelHeightIn: positive(input.parcelHeightIn),
      parcelWeightLb: positive(input.parcelWeightLb),
    };
  })
  .handler(async ({ data, context }): Promise<{ listingId: string }> => {
    const client = context.supabase as any;
    if (data.requestId) {
      const { requestId, ...input } = data;
      const { data: outcome, error } = await client.rpc("mobile_commit_listing", {
        _request: requestId,
        _input: {
          ...input,
          itemDetails: normalizeClassifiedItemDetails(data.category, data.itemDetails),
          vehicle: vehicleForRpc(data.vehicle),
          home: homeForRpc(data.home),
          job: jobForRpc(data.job),
          service: serviceForRpc(data.service),
          pet: petForRpc(data.pet),
        },
      });
      if (error || !outcome?.listingId)
        throw new Error(error?.message ?? "We could not submit this listing.");
      return { listingId: outcome.listingId as string };
    }
    const { data: category, error: categoryError } = await client
      .from("categories")
      .select("id")
      .eq("slug", data.category)
      .maybeSingle();
    if (categoryError) throw new Error(categoryError.message);
    if (!category?.id) throw new Error("Choose a valid classified category.");

    const rpcName =
      data.category === "pets" && data.priceCents === 0
        ? "create_free_pet_listing"
        : "create_classified_listing";
    const { data: listingId, error } = await client.rpc(rpcName, {
      _title: data.title,
      _description: data.description,
      _category_id: category.id,
      _price_cents: data.priceCents,
      _item_condition: data.condition,
      _seller_note: data.sellerNote ?? null,
      _region: data.region,
      _city: data.city,
      _state: data.state,
      _postal_code: data.postalCode ?? null,
      _fulfillment_mode: data.fulfillmentMode,
      _parcel_length_in: data.parcelLengthIn ?? null,
      _parcel_width_in: data.parcelWidthIn ?? null,
      _parcel_height_in: data.parcelHeightIn ?? null,
      _parcel_weight_lb: data.parcelWeightLb ?? null,
      _evidence_paths: data.evidencePaths,
      _public_media_paths: data.publicMediaPaths,
      _vehicle: vehicleForRpc(data.vehicle),
      _home: homeForRpc(data.home),
      _job: jobForRpc(data.job),
      _service: serviceForRpc(data.service),
      _pet: petForRpc(data.pet),
    });
    if (error) throw new Error(error.message);
    const itemDetails = normalizeClassifiedItemDetails(data.category, data.itemDetails);
    const { error: itemDetailsError } = await client
      .from("classified_listing_details")
      .update({ item_details: itemDetails })
      .eq("listing_id", listingId);
    if (itemDetailsError) throw new Error(itemDetailsError.message);
    return { listingId: listingId as string };
  });

export type ClassifiedListingEditor = {
  id: string;
  title: string;
  description: string;
  category: string;
  priceCents: number;
  condition: string;
  sellerNote: string;
  itemDetails: Record<string, string>;
  state: string;
  region: string;
  city: string;
  postalCode: string;
  fulfillmentMode: string;
  vehicle: ClassifiedVehicle | null;
  pet: ClassifiedPet | null;
  home: ClassifiedHomeDetails | null;
  job: ClassifiedJobDetails | null;
  service: ClassifiedServiceDetails | null;
  parcelLengthIn: string;
  parcelWidthIn: string;
  parcelHeightIn: string;
  parcelWeightLb: string;
  status: string;
  approvedAt: string | null;
  imageUrls: string[];
};

const EDITOR_DETAILS_SELECT =
  "state,region,city,postal_code,fulfillment_mode,item_details,vehicle_make,vehicle_model,vehicle_year,vehicle_trim,vehicle_mileage,vehicle_body_style,vehicle_transmission,vehicle_drivetrain,vehicle_fuel_type,vehicle_exterior_color,vehicle_title_status,vin," +
  "home_mode,home_property_type,home_bedrooms,home_bathrooms,home_square_feet,home_year_built,home_acreage,home_heating,home_cooling,home_garage_parking,home_yard,home_appliances_included,home_floor_coverings,home_basement_type,home_exterior_material,home_special_features,home_hoa_fees,home_school_district,home_lease_length,home_available,home_pets_policy,home_smoking_policy,home_open_house," +
  "job_category,job_employer_name,job_employer_address,job_pay_type,job_pay_min,job_pay_max,job_employment_type,job_experience_required,job_education_level,job_responsibilities,job_qualifications,job_application_method,job_application_external_contact," +
  "service_subcategory,service_area,service_availability,service_business_address,service_license_number,service_license_lookup_url,service_offerings,service_pricing_type,service_price_max_cents," +
  "pet_subcategory,pet_species,pet_breed,pet_name,pet_age,pet_sex,pet_placement_type,pet_offered_by,pet_hypoallergenic,pet_vaccinated,pet_spayed_neutered,pet_microchipped,pet_records_available,pet_good_with_kids,pet_good_with_dogs,pet_good_with_cats,pet_indoor_outdoor,pet_special_needs,pet_breeding_terms";

export const getClassifiedListingEditor = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: { listingId: string }) => ({ listingId: String(input.listingId) }))
  .handler(async ({ data, context }): Promise<ClassifiedListingEditor | null> => {
    // Seller edit/duplicate reads need the complete private details and media
    // graph. Read through the server client after scoping the ask to the
    // authenticated seller so a restrictive child-table policy cannot turn an
    // owned listing into a misleading "not found" state.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const client = supabaseAdmin as any;
    const { data: row, error } = await client
      .from("asks")
      .select(
        `id,status,approved_at,price_cents,item_condition,seller_note,parcel_length_in,parcel_width_in,parcel_height_in,parcel_weight_lb,products!inner(name,description,categories(slug)),classified_listing_details!inner(${EDITOR_DETAILS_SELECT}),listing_media(storage_path,position)`,
      )
      .eq("id", data.listingId)
      .eq("seller_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return null;

    const record = row as any;
    const media = ((record.listing_media ?? []) as { storage_path: string; position: number }[])
      .sort((a, b) => a.position - b.position)
      .map((item) => item.storage_path);
    const urls = await signListingMedia(media);
    return classifiedListingEditorFromRecord(
      record,
      media.map((path) => urls.get(path)).filter((url): url is string => Boolean(url)),
    );
  });

/** Shared domain projection; callers scope ownership before providing a record. */
export function classifiedListingEditorFromRecord(
  record: any,
  imageUrls: string[],
): ClassifiedListingEditor {
  const details = record.classified_listing_details as Record<string, unknown>;
  const category = record.products?.categories?.slug ?? "general";
  const description = record.products?.description ?? "";
  return {
    id: record.id,
    title: record.products?.name ?? "",
    description,
    category,
    priceCents: Number(record.price_cents),
    condition: record.item_condition,
    sellerNote: record.seller_note ?? "",
    itemDetails: normalizeClassifiedItemDetails(
      category,
      (details["item_details"] as Record<string, unknown> | null) ?? {},
    ),
    state: String(details["state"] ?? "ID").toUpperCase(),
    region: String(details["region"] ?? ""),
    city: String(details["city"] ?? ""),
    postalCode: String(details["postal_code"] ?? ""),
    fulfillmentMode: String(details["fulfillment_mode"] ?? "local_pickup"),
    vehicle: vehicleOf(details),
    home: homeOf(details),
    job: jobOf(details, description),
    service: serviceOf(details, description, Number(record.price_cents)),
    pet: petOf(details),
    parcelLengthIn: record.parcel_length_in == null ? "" : String(record.parcel_length_in),
    parcelWidthIn: record.parcel_width_in == null ? "" : String(record.parcel_width_in),
    parcelHeightIn: record.parcel_height_in == null ? "" : String(record.parcel_height_in),
    parcelWeightLb: record.parcel_weight_lb == null ? "" : String(record.parcel_weight_lb),
    status: record.status,
    approvedAt: record.approved_at ?? null,
    imageUrls,
  };
}

export type UpdateClassifiedListingInput = {
  listingId: string;
  title: string;
  description: string;
  category: string;
  priceCents: number;
  condition: string;
  sellerNote?: string | undefined;
  state: string;
  region: string;
  city: string;
  postalCode?: string | undefined;
  fulfillmentMode: string;
  parcelLengthIn?: number | null;
  parcelWidthIn?: number | null;
  parcelHeightIn?: number | null;
  parcelWeightLb?: number | null;
  vehicle?: ClassifiedListingInput["vehicle"];
  home?: ClassifiedListingInput["home"];
  job?: ClassifiedListingInput["job"];
  service?: ClassifiedListingInput["service"];
  pet?: ClassifiedListingInput["pet"];
  itemDetails?: ClassifiedListingInput["itemDetails"];
  publicMediaPaths?: string[];
};

export const updateClassifiedListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: UpdateClassifiedListingInput): UpdateClassifiedListingInput => {
    const parsed = classifiedListingSchema.parse(input);
    return {
      ...parsed,
      listingId: String(input.listingId),
      publicMediaPaths: (input.publicMediaPaths ?? []).filter(Boolean).slice(0, 8),
      parcelLengthIn: input.parcelLengthIn ?? null,
      parcelWidthIn: input.parcelWidthIn ?? null,
      parcelHeightIn: input.parcelHeightIn ?? null,
      parcelWeightLb: input.parcelWeightLb ?? null,
    };
  })
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const client = context.supabase as any;
    const { data: category, error: categoryError } = await client
      .from("categories")
      .select("id")
      .eq("slug", data.category)
      .maybeSingle();
    if (categoryError) throw new Error(categoryError.message);
    if (!category?.id) throw new Error("Choose a valid classified category.");

    const rpcName =
      data.category === "pets" && data.priceCents === 0
        ? "update_free_pet_listing"
        : "update_classified_listing";
    const { error } = await client.rpc(rpcName, {
      _listing_id: data.listingId,
      _title: data.title,
      _description: data.description,
      _category_id: category.id,
      _price_cents: data.priceCents,
      _item_condition: data.condition,
      _seller_note: data.sellerNote ?? null,
      _region: data.region,
      _city: data.city,
      _state: data.state,
      _postal_code: data.postalCode ?? null,
      _fulfillment_mode: data.fulfillmentMode,
      _parcel_length_in: data.parcelLengthIn ?? null,
      _parcel_width_in: data.parcelWidthIn ?? null,
      _parcel_height_in: data.parcelHeightIn ?? null,
      _parcel_weight_lb: data.parcelWeightLb ?? null,
      _vehicle: vehicleForRpc(data.vehicle),
      _home: homeForRpc(data.home),
      _job: jobForRpc(data.job),
      _service: serviceForRpc(data.service),
      _pet: petForRpc(data.pet),
    });
    if (error) throw new Error(error.message);
    const itemDetails = normalizeClassifiedItemDetails(data.category, data.itemDetails);
    const { error: itemDetailsError } = await client
      .from("classified_listing_details")
      .update({ item_details: itemDetails })
      .eq("listing_id", data.listingId);
    if (itemDetailsError) throw new Error(itemDetailsError.message);
    if (data.publicMediaPaths && data.publicMediaPaths.length > 0) {
      const replaced = await client.rpc("replace_listing_media", {
        _ask_id: data.listingId,
        _paths: data.publicMediaPaths,
      });
      if (replaced.error) throw new Error(replaced.error.message);
    }
    return { ok: true };
  });

const PAGE_SIZE = CLASSIFIEDS_PAGE_SIZE;

const LISTING_SELECT =
  "id, product_id, variant_id, seller_id, dealer_id, price_cents, currency, item_condition, seller_note, created_at, expires_at, featured_until, promoted_at, ranking_at, " +
  "products!inner(id, slug, name, description, status, category_id, brands(name), categories(slug, name)), " +
  "dealer_profiles(display_name, slug, logo_url, city, state, website, address_line1, postal_code, owner_user_id, phone), " +
  "classified_listing_details!inner(region, city, state, postal_code, fulfillment_mode, item_details, vehicle_make, vehicle_model, vehicle_year, vehicle_trim, vehicle_mileage, vehicle_body_style, vehicle_transmission, vehicle_drivetrain, vehicle_fuel_type, vehicle_exterior_color, vehicle_title_status, vin, " +
  "home_mode, home_property_type, home_bedrooms, home_bathrooms, home_square_feet, home_year_built, home_acreage, home_acres, home_heating, home_cooling, home_garage_parking, home_yard, home_appliances_included, home_floor_coverings, home_basement_type, home_exterior_material, home_special_features, home_hoa_fees, home_school_district, home_lease_length, home_available, home_pets_policy, home_smoking_policy, home_open_house, " +
  "job_category, job_employer_name, job_employer_address, job_pay_type, job_pay_min, job_pay_max, job_employment_type, job_experience_required, job_education_level, job_responsibilities, job_qualifications, job_application_method, job_application_external_contact, " +
  "service_subcategory, service_area, service_availability, service_business_address, service_license_number, service_license_lookup_url, service_offerings, service_pricing_type, service_price_max_cents, " +
  "pet_subcategory, pet_species, pet_breed, pet_name, pet_age, pet_sex, pet_placement_type, pet_offered_by, pet_hypoallergenic, pet_vaccinated, pet_spayed_neutered, pet_microchipped, pet_records_available, pet_good_with_kids, pet_good_with_dogs, pet_good_with_cats, pet_indoor_outdoor, pet_special_needs, pet_breeding_terms), " +
  "listing_media(id, storage_path, position)";

// These exact records were created for release verification. Keep a public
// read shield until the hosted database has applied the matching cleanup
// migration; normal seller listings are unaffected.
const RELEASE_QA_LISTING_NAMES = new Set([
  "mvp test cordless drill",
  "qa messaging test",
  "resend delivery qa",
  "qa pet listing - do not contact",
]);

export function isReleaseQaListing(row: Record<string, unknown>) {
  const product = row["products"] as { name?: unknown } | null;
  return RELEASE_QA_LISTING_NAMES.has(
    String(product?.name ?? "")
      .trim()
      .toLowerCase(),
  );
}

/** PostgREST `or=` treats these as structural characters; escape them. */
function escapeFilterValue(value: string) {
  return value.replace(/[\\,.()]/g, "\\$&");
}

function applyReferencedFilter(query: any, field: string, values: string[]) {
  if (values.length === 1) return query.eq(`classified_listing_details.${field}`, values[0]);
  return query.or(values.map((value) => `${field}.eq.${escapeFilterValue(value)}`).join(","), {
    referencedTable: "classified_listing_details",
  });
}

function applyReferencedContains(query: any, field: string, value: string) {
  return query.ilike(`classified_listing_details.${field}`, `%${escapeLikeValue(value)}%`);
}

function applyReferencedContainsAny(query: any, field: string, value: string) {
  const values = filterValues(value);
  if (values.length <= 1) return applyReferencedContains(query, field, values[0] ?? value);
  return query.or(
    values.map((item) => `${field}.ilike.*${escapeFilterValue(escapeLikeValue(item))}*`).join(","),
    { referencedTable: "classified_listing_details" },
  );
}

function postedSince(value: ClassifiedBrowseInput["postedWithin"]) {
  if (!value) return undefined;
  const hours = value === "hour" ? 1 : value === "day" ? 24 : value === "week" ? 24 * 7 : 24 * 30;
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function vehicleOf(details: Record<string, unknown>): ClassifiedVehicle | null {
  const make = (details["vehicle_make"] as string | null) ?? null;
  const model = (details["vehicle_model"] as string | null) ?? null;
  const year = (details["vehicle_year"] as number | null) ?? null;
  if (!make && !model && year == null) return null;
  return {
    year,
    make,
    model,
    trim: (details["vehicle_trim"] as string | null) ?? null,
    mileage: (details["vehicle_mileage"] as number | null) ?? null,
    bodyStyle: (details["vehicle_body_style"] as string | null) ?? null,
    transmission: (details["vehicle_transmission"] as string | null) ?? null,
    drivetrain: (details["vehicle_drivetrain"] as string | null) ?? null,
    fuelType: (details["vehicle_fuel_type"] as string | null) ?? null,
    exteriorColor: (details["vehicle_exterior_color"] as string | null) ?? null,
    titleStatus: (details["vehicle_title_status"] as string | null) ?? null,
    vin: (details["vin"] as string | null) ?? null,
  };
}

/** Home/job/service JSON keys are stored camelCase, matching the SQL extraction. */
function homeForRpc(home: ClassifiedListingInput["home"] | undefined) {
  return home ?? {};
}
function jobForRpc(job: ClassifiedListingInput["job"] | undefined) {
  return job ?? {};
}
function serviceForRpc(service: ClassifiedListingInput["service"] | undefined) {
  return service ?? {};
}

function petForRpc(pet: ClassifiedListingInput["pet"] | undefined) {
  return pet ?? {};
}

function homeOf(details: Record<string, unknown>): ClassifiedHomeDetails | null {
  const mode = (details["home_mode"] as string | null) ?? null;
  const propertyType = (details["home_property_type"] as string | null) ?? null;
  if (!mode || !propertyType) return null;
  const bedrooms = details["home_bedrooms"] as number | null;
  const bathrooms = details["home_bathrooms"] as number | null;
  return {
    mode: mode as ClassifiedHomeDetails["mode"],
    propertyType,
    bedrooms: bedrooms == null ? null : Number(bedrooms),
    bathrooms: bathrooms == null ? null : Number(bathrooms),
    squareFeet: (details["home_square_feet"] as number | null) ?? null,
    yearBuilt: (details["home_year_built"] as number | null) ?? null,
    acres: (details["home_acres"] as number | null) ?? null,
    acreage: (details["home_acreage"] as string | null) ?? null,
    heating: (details["home_heating"] as string | null) ?? null,
    cooling: (details["home_cooling"] as string | null) ?? null,
    garageParking: (details["home_garage_parking"] as string | null) ?? null,
    yard: (details["home_yard"] as string | null) ?? null,
    appliancesIncluded: (details["home_appliances_included"] as string | null) ?? null,
    floorCoverings: (details["home_floor_coverings"] as string | null) ?? null,
    basementType: (details["home_basement_type"] as string | null) ?? null,
    exteriorMaterial: (details["home_exterior_material"] as string | null) ?? null,
    specialFeatures: (details["home_special_features"] as string | null) ?? null,
    hoaFees: (details["home_hoa_fees"] as string | null) ?? null,
    schoolDistrict: (details["home_school_district"] as string | null) ?? null,
    leaseLength: (details["home_lease_length"] as string | null) ?? null,
    available: (details["home_available"] as string | null) ?? null,
    pets: (details["home_pets_policy"] as string | null) ?? null,
    smoking: (details["home_smoking_policy"] as string | null) ?? null,
    openHouse: (details["home_open_house"] as string | null) ?? null,
  };
}

function jobOf(details: Record<string, unknown>, description: string): ClassifiedJobDetails | null {
  const employerName = (details["job_employer_name"] as string | null) ?? null;
  const payType = (details["job_pay_type"] as string | null) ?? null;
  const employmentType = (details["job_employment_type"] as string | null) ?? null;
  if (!employerName || !payType || !employmentType) return null;
  const qualifications = details["job_qualifications"] as string[] | null;
  return {
    category: (details["job_category"] as string | null) ?? null,
    employerName,
    employerAddress: (details["job_employer_address"] as string | null) ?? null,
    payType: payType as ClassifiedJobDetails["payType"],
    payMin: Number(details["job_pay_min"] ?? 0),
    payMax: Number(details["job_pay_max"] ?? 0),
    employmentType: employmentType as ClassifiedJobDetails["employmentType"],
    experienceRequired: (details["job_experience_required"] as string | null) ?? null,
    educationLevel: (details["job_education_level"] as string | null) ?? null,
    jobSummary: description,
    responsibilities: (details["job_responsibilities"] as string[] | null) ?? [],
    ...(qualifications ? { qualifications } : {}),
    applicationMethod:
      (details["job_application_method"] as string | null as "gemlist" | "external") ?? "gemlist",
    applicationExternalContact:
      (details["job_application_external_contact"] as string | null) ?? null,
  };
}

function serviceOf(
  details: Record<string, unknown>,
  description: string,
  priceCents: number,
): ClassifiedServiceDetails | null {
  const subcategory = (details["service_subcategory"] as string | null) ?? null;
  const serviceArea = (details["service_area"] as string | null) ?? null;
  if (!subcategory || !serviceArea) return null;
  const pricingType =
    (details["service_pricing_type"] as ClassifiedServiceDetails["pricingType"]) ??
    (priceCents > 0 ? "flat" : "quote");
  const priceMaxCents =
    details["service_price_max_cents"] == null ? null : Number(details["service_price_max_cents"]);
  return {
    subcategory,
    pricingType,
    priceMaxCents,
    pricing:
      pricingType === "quote"
        ? "Call for quote"
        : priceMaxCents != null && priceMaxCents > priceCents
          ? `From ${priceCents === 0 ? "$0" : formatClassifiedPrice(priceCents)} to ${formatClassifiedPrice(priceMaxCents)}`
          : formatClassifiedPrice(priceCents),
    serviceArea,
    availability: (details["service_availability"] as string | null) ?? "",
    serviceSummary: description,
    offerings: (details["service_offerings"] as string[] | null) ?? [],
    businessAddress: (details["service_business_address"] as string | null) ?? null,
    licenseNumber: (details["service_license_number"] as string | null) ?? null,
    licenseLookupUrl: (details["service_license_lookup_url"] as string | null) ?? null,
  };
}

function petOf(details: Record<string, unknown>): ClassifiedPet | null {
  const subcategory = normalizePetSubcategory(details["pet_subcategory"] as string | null) ?? null;
  const species = normalizePetSpecies(details["pet_species"] as string | null) ?? null;
  const placementType = (details["pet_placement_type"] as string | null) ?? null;
  const offeredBy = (details["pet_offered_by"] as string | null) ?? null;
  if (!subcategory || !species || !placementType || !offeredBy) return null;
  return {
    subcategory,
    species,
    breed: (details["pet_breed"] as string | null) ?? null,
    name: (details["pet_name"] as string | null) ?? null,
    age: (details["pet_age"] as string | null) ?? null,
    sex: (details["pet_sex"] as string | null) ?? null,
    placementType,
    offeredBy,
    hypoallergenic: (details["pet_hypoallergenic"] as string | null) ?? null,
    vaccinated: (details["pet_vaccinated"] as string | null) ?? null,
    spayedNeutered: (details["pet_spayed_neutered"] as string | null) ?? null,
    microchipped: (details["pet_microchipped"] as string | null) ?? null,
    recordsAvailable: (details["pet_records_available"] as string | null) ?? null,
    goodWithKids: (details["pet_good_with_kids"] as string | null) ?? null,
    goodWithDogs: (details["pet_good_with_dogs"] as string | null) ?? null,
    goodWithCats: (details["pet_good_with_cats"] as string | null) ?? null,
    indoorOutdoor: (details["pet_indoor_outdoor"] as string | null) ?? null,
    specialNeeds: (details["pet_special_needs"] as string | null) ?? null,
    breedingTerms: (details["pet_breeding_terms"] as string | null) ?? null,
  };
}

function sortedMedia(row: Record<string, unknown>): string[] {
  const media = (row["listing_media"] as { storage_path: string; position: number }[] | null) ?? [];
  return [...media]
    .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0))
    .map((item) => item.storage_path);
}

/** Card photos are shown at most ~330 CSS px wide; 640 covers 2x screens. */
const CARD_PHOTO_WIDTH = 640;
/**
 * Thumbnail links last a day and are reused until an hour before they
 * expire. Supabase's CDN caches a resized photo per link, so a link signed
 * fresh on every render missed that cache each time (about 0.4-0.7 s to
 * resize again vs 0.15 s cached). The trade-off: a taken-down listing's card
 * photo stays reachable for up to a day by someone who already has its link.
 * Links are kept in the listing_thumbnail_links table so every server
 * instance reuses them (the host runs requests on fresh instances, so memory
 * alone rarely hits); without that table, only the in-memory copy is used.
 */
const THUMBNAIL_LINK_SECONDS = 24 * 60 * 60;
const THUMBNAIL_REUSE_MS = (THUMBNAIL_LINK_SECONDS - 60 * 60) * 1000;
const thumbnailLinks = new Map<string, { url: string; reuseUntil: number }>();

/**
 * Signed links to resized copies of listing photos, for listing cards:
 * Supabase's image transformer serves them at CARD_PHOTO_WIDTH (and as WebP
 * where the browser accepts it) instead of the full upload. Each link is
 * signed with its size, so they're signed one by one, in parallel. Any photo
 * that can't be signed this way falls back to the full-size link.
 */
export async function signListingThumbnails(paths: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths)];
  if (unique.length === 0) return new Map();
  const { currentPhotoMode, signPrivatePhotoUrls } = await getPhotoStorageModule();
  if (currentPhotoMode() === "r2")
    return signPrivatePhotoUrls("listing-media", unique, THUMBNAIL_LINK_SECONDS, true);
  const now = Date.now();
  const resized = new Map<string, string>();
  for (const path of unique) {
    const cached = thumbnailLinks.get(path);
    if (cached && cached.reuseUntil > now) resized.set(path, cached.url);
  }
  let toSign = unique.filter((path) => !resized.has(path));
  if (toSign.length) {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const links = (supabaseAdmin as any).from("listing_thumbnail_links");
      // Links another server instance already signed.
      const { data: stored } = await links
        .select("path, url, reuse_until")
        .in("path", toSign)
        .gt("reuse_until", new Date(now).toISOString());
      for (const row of (stored ?? []) as { path: string; url: string; reuse_until: string }[]) {
        resized.set(row.path, row.url);
        thumbnailLinks.set(row.path, { url: row.url, reuseUntil: Date.parse(row.reuse_until) });
      }
      toSign = toSign.filter((path) => !resized.has(path));

      const bucket = supabaseAdmin.storage.from("listing-media");
      const signed: { path: string; url: string; reuse_until: string }[] = [];
      await Promise.all(
        toSign.map(async (path) => {
          const { data } = await bucket.createSignedUrl(path, THUMBNAIL_LINK_SECONDS, {
            transform: { width: CARD_PHOTO_WIDTH, quality: 70 },
          });
          if (!data?.signedUrl) return;
          resized.set(path, data.signedUrl);
          thumbnailLinks.set(path, { url: data.signedUrl, reuseUntil: now + THUMBNAIL_REUSE_MS });
          signed.push({
            path,
            url: data.signedUrl,
            reuse_until: new Date(now + THUMBNAIL_REUSE_MS).toISOString(),
          });
        }),
      );
      if (signed.length) {
        // Missing table or a failed write only means the next render signs again.
        const { error } = await links.upsert(signed);
        if (error && !/listing_thumbnail_links/.test(error.message))
          console.warn("Thumbnail links not stored", error.message);
      }
    } catch (error) {
      console.error("Could not sign resized listing photos", error);
    }
    // Keep the reuse cache bounded on long-lived server instances.
    if (thumbnailLinks.size > 5000) {
      for (const [path, entry] of thumbnailLinks) {
        if (entry.reuseUntil <= now || thumbnailLinks.size > 4000) thumbnailLinks.delete(path);
      }
    }
  }
  const missing = unique.filter((path) => !resized.has(path));
  if (missing.length)
    for (const [path, url] of await signListingMedia(missing)) resized.set(path, url);
  return resized;
}

// Signing requires the service-role client -- the anon/authenticated clients
// can't call storage's createSignedUrls even for objects their own RLS
// policies would let them read. Every caller has already scoped which rows
// (and therefore which paths) the viewer is allowed to see before this runs.
async function signListingMedia(paths: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths)];
  if (unique.length === 0) return new Map();

  try {
    const { signPrivatePhotoUrls } = await getPhotoStorageModule();
    return await signPrivatePhotoUrls("listing-media", unique);
  } catch (error) {
    // A missing storage signing secret must degrade to image-less cards rather
    // than taking down public browse and homepage routes.
    console.error("Could not sign classified listing media", error);
    return new Map();
  }
}

async function signedAdminUrls(bucket: string, paths: string[] | null): Promise<string[]> {
  if (!paths?.length) return [];

  try {
    if (bucket === "listing-media" || bucket === "ask-evidence") {
      const { signPrivatePhotoUrls } = await getPhotoStorageModule();
      const signed = await signPrivatePhotoUrls(bucket, paths);
      return paths.map((path) => signed.get(path)).filter((url): url is string => Boolean(url));
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.storage
      .from(bucket)
      .createSignedUrls(paths, 60 * 60);
    if (error) return [];
    return (data ?? [])
      .map((item) => item.signedUrl)
      .filter((url): url is string => typeof url === "string" && url.length > 0);
  } catch (error) {
    console.error("Could not sign classified media", error);
    return [];
  }
}

function toCard(row: Record<string, unknown>, urlByPath: Map<string, string>): ClassifiedCard {
  const product = row["products"] as {
    id: string;
    slug: string;
    name: string;
    description: string | null;
    categories: { slug: string; name: string } | null;
  };
  const details = row["classified_listing_details"] as Record<string, unknown>;
  const firstPath = sortedMedia(row)[0];
  const priceCents = row["price_cents"] as number;
  const description = product.description ?? "";
  return {
    id: row["id"] as string,
    title: product.name,
    ...(row["seller_id"]
      ? { discoverySellerKey: discoverySellerToken("member", String(row["seller_id"])) }
      : {}),
    productId: product.id,
    productSlug: product.slug,
    priceCents,
    ...((details["item_details"] as Record<string, unknown> | null)?.priceOnRequest === "true" &&
    priceCents === 0
      ? { priceOnRequest: true }
      : {}),
    currency: (row["currency"] as string) ?? "USD",
    city: details["city"] as string,
    state: ((details["state"] as string | null) ?? "ID").toUpperCase(),
    region: details["region"] as string,
    postalCode: (details["postal_code"] as string | null) ?? null,
    categorySlug: product.categories?.slug ?? null,
    categoryName: product.categories?.name ?? null,
    itemDetails: normalizeClassifiedItemDetails(
      product.categories?.slug ?? "general",
      (details["item_details"] as Record<string, unknown> | null) ?? {},
    ),
    condition: row["item_condition"] as string,
    fulfillmentMode: details["fulfillment_mode"] as string,
    createdAt: row["created_at"] as string,
    isFeatured:
      typeof row["featured_until"] === "string" &&
      new Date(row["featured_until"] as string).getTime() > Date.now(),
    imageUrl: (firstPath ? (urlByPath.get(firstPath) ?? null) : null) as string | null,
    vehicle: vehicleOf(details),
    pet: petOf(details),
    home: homeOf(details),
    job: jobOf(details, description),
    service: serviceOf(details, description, priceCents),
    dealer: row["dealer_profiles"]
      ? {
          displayName: (row["dealer_profiles"] as any).display_name,
          slug: (row["dealer_profiles"] as any).slug,
          logoUrl: (row["dealer_profiles"] as any).logo_url ?? null,
          city: (row["dealer_profiles"] as any).city ?? null,
          state: (row["dealer_profiles"] as any).state ?? null,
          website: (row["dealer_profiles"] as any).website ?? null,
          address: (row["dealer_profiles"] as any).address_line1 ?? null,
          postalCode: (row["dealer_profiles"] as any).postal_code ?? null,
        }
      : null,
  };
}

function previewListingKey(listing: ClassifiedCard) {
  return [
    listing.title.trim().toLowerCase(),
    listing.categorySlug ?? "",
    listing.priceCents,
    listing.city.trim().toLowerCase(),
    listing.state.trim().toUpperCase(),
  ].join("|");
}

function mockCard(listing: (typeof mockClassifiedListings)[number]): ClassifiedCard {
  return {
    id: listing.id,
    title: listing.title,
    productId: listing.productId,
    productSlug: listing.productSlug,
    priceCents: listing.priceCents,
    currency: "USD",
    city: listing.city,
    state: listing.state,
    region: listing.region,
    postalCode: listing.postalCode,
    categorySlug: listing.categorySlug,
    categoryName: listing.categoryName,
    condition: listing.condition,
    fulfillmentMode: listing.fulfillmentMode,
    createdAt: listing.createdAt,
    isFeatured: false,
    imageUrl: listing.images[0]?.url ?? null,
    vehicle: listing.vehicle
      ? {
          ...listing.vehicle,
        }
      : null,
    pet: listing.pet ?? null,
    home: listing.home ?? null,
    job: listing.job ?? null,
    service: listing.service ?? null,
    isMock: true,
    listingNumber: listing.listingNumber,
  };
}

function mockDetail(listing: (typeof mockClassifiedListings)[number]): ClassifiedDetail {
  const communitySlug = listing.home?.community?.slug;
  const communityListings = communitySlug
    ? mockClassifiedListings
        .filter((other) => other.id !== listing.id && other.home?.community?.slug === communitySlug)
        .map(mockCard)
    : undefined;
  const communityFloorplans = communitySlug
    ? homeCommunities[communitySlug]?.floorplans
    : undefined;
  const employerName = listing.job?.employerName;
  const employerListings = employerName
    ? mockClassifiedListings
        .filter((other) => other.id !== listing.id && other.job?.employerName === employerName)
        .map(mockCard)
    : undefined;
  return {
    ...mockCard(listing),
    description: listing.description,
    postalCode: listing.postalCode,
    expiresAt: listing.expiresAt,
    sellerNote: listing.sellerNote,
    variantId: `${listing.id}-variant`,
    seller: listing.seller,
    employerListings,
    images: listing.images,
    communityListings,
    communityFloorplans,
  };
}

function mockMatches(
  listing: (typeof mockClassifiedListings)[number],
  data: ClassifiedBrowseInput,
) {
  if (data.group === "recreational" && !isRecreationalVehicleCategory(listing.categorySlug))
    return false;
  if (data.group === "motors" && data.vehicleSection !== "commercial" && !listing.vehicle)
    return false;
  if (data.group === "classifieds" && listing.vehicle) return false;
  if (data.vehicleSection === "commercial") {
    if (!isIndustrialVehicleListing(listing)) return false;
  } else if (data.category && data.category !== listing.categorySlug) return false;
  if (data.category === "other-real-estate" && data.homeTab && listing.home?.mode !== data.homeTab)
    return false;
  if (
    data.group === "classifieds" &&
    !classifiedCategories.some(
      (item) => item.slug === listing.categorySlug && item.group === "classifieds",
    )
  )
    return false;
  if (data.q) {
    const needle = data.q.toLowerCase();
    if (
      !`${listing.title} ${data.searchDescriptions === false ? "" : listing.description}`
        .toLowerCase()
        .includes(needle)
    )
      return false;
  }
  if (data.state && !hasClassifiedRadiusCenter(data) && data.state !== listing.state) return false;
  if (data.postalCode && !listing.postalCode.startsWith(data.postalCode)) return false;
  if (
    data.city &&
    !data.radiusMiles &&
    !listing.city.toLowerCase().includes(data.city.toLowerCase())
  )
    return false;
  if (
    (data.city || (data.latitude != null && data.longitude != null)) &&
    data.radiusMiles != null &&
    !isWithinClassifiedRadius({
      city: data.city,
      cityState: data.state,
      listingCity: listing.city,
      listingState: listing.state,
      latitude: data.latitude,
      longitude: data.longitude,
      radiusMiles: data.radiusMiles,
    })
  )
    return false;
  if (data.sellerSlug && data.sellerSlug !== listing.seller.slug) return false;
  if (data.condition && !filterValues(data.condition).includes(listing.condition)) return false;
  if (
    data.fulfillment &&
    !filterValues(data.fulfillment).some(
      (value) => value === listing.fulfillmentMode || value === "both",
    )
  )
    return false;
  if (
    listing.categorySlug === "services" &&
    listing.priceCents <= 0 &&
    (data.priceMin != null || data.priceMax != null)
  )
    return false;
  if (data.priceMin != null && listing.priceCents < data.priceMin * 100) return false;
  if (data.priceMax != null && listing.priceCents > data.priceMax * 100) return false;
  if (
    data.itemDetailKey &&
    data.itemDetailValue &&
    !(listing as { itemDetails?: Record<string, string> }).itemDetails?.[data.itemDetailKey]
      ?.toLowerCase()
      .includes(data.itemDetailValue.toLowerCase())
  )
    return false;
  const firearmDetails = (listing as { itemDetails?: Record<string, string> }).itemDetails;
  for (const [filter, key] of [
    [data.firearmListingType, "listingType"],
    [data.firearmType, "firearmType"],
    [data.firearmBrand, "brand"],
    [data.firearmAccessoryType, "accessoryType"],
  ] as const) {
    if (filter && firearmDetails?.[key]?.toLowerCase() !== filter.toLowerCase()) return false;
  }
  if (data.vehicleSection === "cars" && isCommercialTruck(listing)) return false;
  if (data.powersportsOnly && !isPowersportsCategory(listing.categorySlug)) return false;
  if (!matchesPowersportsDetails(firearmDetails ?? {}, data)) return false;
  if (!matchesRvSpecs(firearmDetails, data)) return false;
  if (
    data.trim &&
    !filterValues(data.trim).some(
      (trim) => trim.toLowerCase() === listing.vehicle?.trim?.toLowerCase(),
    )
  )
    return false;
  if (data.make) {
    const make = listing.vehicle?.make ?? "";
    const matches =
      data.category === "rvs-campers"
        ? filterValues(data.make).map(rvMakeKey).includes(rvMakeKey(make))
        : filterValues(data.make).includes(make);
    if (!matches) return false;
  }
  if (data.model && !filterValues(data.model).includes(listing.vehicle?.model ?? "")) return false;
  if (data.yearMin != null && (listing.vehicle?.year ?? -1) < data.yearMin) return false;
  if (data.yearMax != null && (listing.vehicle?.year ?? -1) > data.yearMax) return false;
  if (
    data.mileageMax != null &&
    (listing.vehicle?.mileage ?? Number.POSITIVE_INFINITY) > data.mileageMax
  )
    return false;
  if (data.bodyStyle && !filterValues(data.bodyStyle).includes(listing.vehicle?.bodyStyle ?? ""))
    return false;
  if (
    data.transmission &&
    !filterValues(data.transmission).includes(listing.vehicle?.transmission ?? "")
  )
    return false;
  if (data.drivetrain && !filterValues(data.drivetrain).includes(listing.vehicle?.drivetrain ?? ""))
    return false;
  if (data.fuelType && !filterValues(data.fuelType).includes(listing.vehicle?.fuelType ?? ""))
    return false;
  if (
    data.exteriorColor &&
    !filterValues(data.exteriorColor).includes(listing.vehicle?.exteriorColor ?? "")
  )
    return false;
  if (
    data.titleStatus &&
    !filterValues(data.titleStatus).includes(listing.vehicle?.titleStatus ?? "")
  )
    return false;
  if (
    data.homePropertyType &&
    !filterValues(data.homePropertyType).includes(listing.home?.propertyType ?? "")
  )
    return false;
  if (data.homeBedroomsMin != null && (listing.home?.bedrooms ?? -1) < data.homeBedroomsMin)
    return false;
  if (
    data.homeBedroomsMax != null &&
    (listing.home?.bedrooms == null || listing.home.bedrooms > data.homeBedroomsMax)
  )
    return false;
  if (data.homeBathroomsMin != null && (listing.home?.bathrooms ?? -1) < data.homeBathroomsMin)
    return false;
  if (data.homeSquareFeetMin != null && (listing.home?.squareFeet ?? -1) < data.homeSquareFeetMin)
    return false;
  if (data.homeYearBuiltMin != null && (listing.home?.yearBuilt ?? -1) < data.homeYearBuiltMin)
    return false;
  const matchesAnyText = (actual: string | null | undefined, value: string | undefined) =>
    !value ||
    filterValues(value).some((item) => actual?.toLowerCase().includes(item.toLowerCase()));
  if (!matchesAnyText(listing.home?.heating, data.homeHeating)) return false;
  if (!matchesAnyText(listing.home?.cooling, data.homeCooling)) return false;
  if (!matchesAnyText(listing.home?.garageParking, data.homeGarageParking)) return false;
  if (!matchesAnyText(listing.home?.yard, data.homeYard)) return false;
  if (!matchesAnyText(listing.home?.schoolDistrict, data.homeSchoolDistrict)) return false;
  if (
    data.homeLeaseLength &&
    !filterValues(data.homeLeaseLength).some((item) =>
      matchesLeaseLength(listing.home?.leaseLength, item),
    )
  )
    return false;
  if (!matchesAnyText(listing.home?.available, data.homeAvailable)) return false;
  if (!matchesAnyText(listing.home?.pets, data.homePetsPolicy)) return false;
  if (!matchesAnyText(listing.home?.smoking, data.homeSmokingPolicy)) return false;
  if (data.homeAcresMin != null) {
    const acres = Number(listing.home?.acreage?.match(/[0-9]+(?:\.[0-9]+)?/)?.[0] ?? NaN);
    if (!Number.isFinite(acres) || acres < data.homeAcresMin) return false;
  }
  if (data.jobCategory && !filterValues(data.jobCategory).includes(listing.job?.category ?? ""))
    return false;
  if (
    data.jobEmployer &&
    !listing.job?.employerName.toLowerCase().includes(data.jobEmployer.toLowerCase())
  )
    return false;
  if (data.jobPayType && !filterValues(data.jobPayType).includes(listing.job?.payType ?? ""))
    return false;
  if (
    data.jobEmploymentType &&
    !filterValues(data.jobEmploymentType).includes(listing.job?.employmentType ?? "")
  )
    return false;
  if (data.jobPayMin != null && (listing.job?.payMax ?? 0) < data.jobPayMin) return false;
  if (data.jobPayMax != null && (listing.job?.payMin ?? 0) > data.jobPayMax) return false;
  if (
    data.jobExperience &&
    !listing.job?.experienceRequired?.toLowerCase().includes(data.jobExperience.toLowerCase())
  )
    return false;
  if (
    data.jobEducation &&
    !listing.job?.educationLevel?.toLowerCase().includes(data.jobEducation.toLowerCase())
  )
    return false;
  if (
    data.serviceSubcategory &&
    !listing.service?.subcategory.toLowerCase().includes(data.serviceSubcategory.toLowerCase())
  )
    return false;
  if (!matchesAnyText(listing.service?.serviceArea, data.serviceArea)) return false;
  if (!matchesAnyText(listing.service?.availability, data.serviceAvailability)) return false;
  if (data.serviceLicenseRequired && !listing.service?.licenseNumber) return false;
  if (data.hasPhotos && listing.images.length === 0) return false;
  if (data.postedWithin) {
    const createdAfter = postedSince(data.postedWithin);
    if (createdAfter && listing.createdAt < createdAfter) return false;
  }
  if (
    data.petSubcategory &&
    normalizePetSubcategory(listing.pet?.subcategory) !==
      normalizePetSubcategory(data.petSubcategory)
  )
    return false;
  if (
    data.petSpecies &&
    normalizePetSpecies(listing.pet?.species) !== normalizePetSpecies(data.petSpecies)
  )
    return false;
  if (data.petBreed && listing.pet?.breed !== data.petBreed) return false;
  if (data.petPlacementType && listing.pet?.placementType !== data.petPlacementType) return false;
  if (data.petOfferedBy && listing.pet?.offeredBy !== data.petOfferedBy) return false;
  if (data.petSex && listing.pet?.sex !== data.petSex) return false;
  if (data.petAge && !listing.pet?.age?.toLowerCase().includes(data.petAge.toLowerCase()))
    return false;
  for (const [value, actual] of [
    [data.petHypoallergenic, listing.pet?.hypoallergenic],
    [data.petVaccinated, listing.pet?.vaccinated],
    [data.petSpayedNeutered, listing.pet?.spayedNeutered],
    [data.petMicrochipped, listing.pet?.microchipped],
    [data.petRecordsAvailable, listing.pet?.recordsAvailable],
    [data.petGoodWithKids, listing.pet?.goodWithKids],
    [data.petGoodWithDogs, listing.pet?.goodWithDogs],
    [data.petGoodWithCats, listing.pet?.goodWithCats],
    [data.petIndoorOutdoor, listing.pet?.indoorOutdoor],
  ] as const) {
    if (value && actual !== value) return false;
  }
  return true;
}

export type { ClassifiedBrowseInput } from "./classified-browse-contract";
const escapeLikeValue = (value: string) => value.replace(/[\\%_]/g, "\\$&");

export const browseClassifieds = createServerFn({ method: "GET" })
  .validator(normalizeClassifiedBrowseInput)
  .handler(async ({ data }): Promise<ClassifiedBrowseResult> => readPublicBrowse(data));

async function readPublicBrowse(data: ClassifiedBrowseInput): Promise<ClassifiedBrowseResult> {
  const timingsMs: Record<string, number> = {};
  const result = await runBrowseClassifieds(data, { publicBrowse: true, timingsMs });
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader(
    "Server-Timing",
    Object.entries(timingsMs)
      .filter(([stage]) => !stage.endsWith("Start"))
      .map(([stage, duration]) => `browse-${stage};dur=${duration}`)
      .join(", "),
  );
  return result;
}

/** Count public marketplace inventory, including dedicated vehicle and home feeds. */
export const getClassifiedsSearchTotal = createServerFn({ method: "GET" }).handler(
  async (): Promise<number> => {
    const { shortCache, PUBLIC_PAGE_CACHE_MS } = await import("./short-cache.server");
    return shortCache("classifieds-search-total", PUBLIC_PAGE_CACHE_MS, async () => {
      const result = await runBrowseClassifieds(
        { page: 1, sort: "newest" },
        { unfilteredCountOnly: true, readOnlyProviders: true },
      );
      if (result.incomplete)
        throw new Error("The marketplace listing count is temporarily unavailable.");
      return result.total;
    });
  },
);

/** Internal public SEO sample: one merged read, never a provider fetch or an impression write. */
export async function loadSeoBrowseInventory(data: ClassifiedBrowseInput) {
  return runBrowseClassifieds(
    { ...data, page: 1, sort: "newest" },
    {
      pageSize: 192,
      readOnlyProviders: true,
      readOnlyHome: true,
      seoPage: true,
    },
  );
}

/** Mobile discovery reads existing caches; opening the app never spends provider requests. */
export async function loadMobileBrowseInventory(
  data: ClassifiedBrowseInput,
  preferredIds: readonly string[] = [],
) {
  return runBrowseClassifieds(normalizeClassifiedBrowseInput({ ...data, mobileCatalog: true }), {
    readOnlyProviders: true,
    mobileDiscovery: !data.sort && mobileSaleScope(data),
    preferredIds,
  });
}

async function runBrowseClassifieds(
  data: ClassifiedBrowseInput,
  // Internal callers that discard totals can avoid the exact-count query.
  // Public browse keeps accurate counts and limited-results warnings.
  options: {
    prepareHomeVehicleCache?: boolean;
    selectHomePhotos?: boolean;
    readOnlyHome?: boolean;
    readOnlyProviders?: boolean;
    publicBrowse?: boolean;
    seoPage?: boolean;
    mobileDiscovery?: boolean;
    preferredIds?: readonly string[];
    pageSize?: number;
    includeExactCount?: boolean;
    unfilteredCountOnly?: boolean;
    timingsMs?: Record<string, number>;
    timingOriginMs?: number;
  } = {},
): Promise<ClassifiedBrowseResult> {
  {
    const pageSize = options.pageSize ?? PAGE_SIZE;
    const clock = () => (typeof performance === "undefined" ? Date.now() : performance.now());
    const origin = options.timingOriginMs ?? clock();
    async function measure<T>(stage: string, work: () => T | PromiseLike<T>): Promise<T> {
      const started = clock();
      if (options.timingsMs)
        options.timingsMs[`${stage}Start`] = Math.max(0, Math.round(started - origin));
      try {
        return await work();
      } finally {
        if (options.timingsMs)
          options.timingsMs[stage] = Math.max(0, Math.round(clock() - started));
      }
    }
    const client = publicServerClient();
    const page = data.page ?? 1;
    const bestMatchAvailable =
      !options.unfilteredCountOnly && bestMatchEnabled() && supportsBestMatch(data);
    const bestMatch = bestMatchAvailable && data.sort === "best_match";
    if (data.sort === "best_match" && !bestMatch) data = { ...data, sort: "newest" };
    const empty = { listings: [], total: 0, page, pageSize, bestMatchAvailable };
    if (
      isInvertedRange(data.priceMin, data.priceMax) ||
      isInvertedRange(data.yearMin, data.yearMax) ||
      isInvertedRange(data.engineCcMin, data.engineCcMax) ||
      isInvertedRange(data.rvLengthMin, data.rvLengthMax) ||
      isInvertedRange(data.jobPayMin, data.jobPayMax)
    ) {
      return empty;
    }
    const nowIso = new Date().toISOString();

    const groupSlugs =
      data.group === "recreational"
        ? recreationalVehicleSlugs
        : data.group
          ? classifiedCategories
              .filter((category) => category.group === data.group)
              .map((category) => category.slug)
          : [];
    if (!data.category && data.group && groupSlugs.length === 0) return empty;
    // Public reads never perform maintenance writes. Featured ordering uses
    // a caller-invoked computed boolean, so expired purchases cannot rank first.
    const preparedHomeCache = options.prepareHomeVehicleCache
      ? import("./marketcheck.server")
          .then((adapter) => adapter.prepareHomeMarketCheckCache())
          .catch(() => undefined)
      : undefined;
    // Filter through the existing category join in the native SELECT. A
    // separate slug-to-ID request doubled the cold category-page round trips.
    if (
      data.category &&
      (!classifiedCategories.some((category) => category.slug === data.category) ||
        (data.group === "recreational" && !isRecreationalVehicleCategory(data.category)))
    ) {
      return empty;
    }
    const saleFeed = data.mobileCatalog && mobileSaleScope(data);
    const industrialVehicles = data.vehicleSection === "commercial";
    const requestedCategorySlugs = industrialVehicles
      ? ["cars-trucks", "industrial"]
      : data.category
        ? [data.category]
        : data.powersportsOnly
          ? ["motorcycles", "powersports"]
          : groupSlugs;
    const categorySlugs =
      data.mobileCatalog || bestMatch
        ? (requestedCategorySlugs.length
            ? requestedCategorySlugs
            : classifiedCategories.map((c) => c.slug)
          ).filter(
            (slug) =>
              slug !== "firearms" &&
              (!bestMatch || bestMatchCategories.some((category) => category === slug)) &&
              (!saleFeed || !["jobs", "services"].includes(slug)),
          )
        : requestedCategorySlugs;
    if ((data.mobileCatalog || bestMatch) && !categorySlugs.length) return empty;
    const scopedSelection = categorySlugs.length
      ? LISTING_SELECT.replace("categories(slug, name)", "categories!inner(slug, name)")
      : LISTING_SELECT;
    // The empty embeds allow a single, paginatable OR while returning the ordinary listing data.
    const structuredMatch =
      bestMatch && data.q && data.searchDescriptions !== false
        ? bestMatchStructuredFilter(data)
        : undefined;
    const selection = options.unfilteredCountOnly
      ? "id,products!inner(name,status),classified_listing_details!inner(listing_id)"
      : industrialVehicles
        ? scopedSelection +
          ", industrial_category:products(categories!inner()), industrial_details:classified_listing_details(), industrial_title:products(), commercial_details:classified_listing_details()"
        : structuredMatch
          ? scopedSelection + ", match_text:products(), match_facts:classified_listing_details()"
          : scopedSelection;

    let query = client
      .from("asks")
      .select(
        selection,
        options.unfilteredCountOnly
          ? { count: "exact", head: true }
          : options.includeExactCount === false
            ? {}
            : { count: "exact" },
      )
      .eq("status", "active")
      .eq("is_demo", false)
      .not("approved_at", "is", null)
      .gt("expires_at", nowIso)
      .eq("products.status", "published");

    // A database-sorted prefix contains everything that can enter this page
    // when the web merge uses the same order and no later native filter.
    const publicNewestPrefix =
      options.publicBrowse &&
      !data.mobileCatalog &&
      !data.includeAllMocks &&
      !data.sellerSlug &&
      !data.dealerSlug &&
      !data.region &&
      data.radiusMiles == null &&
      (!data.sort || data.sort === "newest") &&
      data.category !== "pets" &&
      !isPowersportsCategory(data.category) &&
      data.category !== "rvs-campers" &&
      data.group !== "recreational" &&
      !data.powersportsOnly;
    if (options.unfilteredCountOnly || publicNewestPrefix) {
      const excludedTitles = [...RELEASE_QA_LISTING_NAMES].map((name) =>
        name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      );
      query = query.not(
        "products.name",
        "imatch",
        `^[[:space:]]*(${excludedTitles.join("|")})[[:space:]]*$`,
      );
    }

    if (categorySlugs.length) query = query.in("products.categories.slug", categorySlugs);
    if (data.q) {
      const q = escapeFilterValue(bestMatch ? escapeLikeValue(data.q) : data.q);
      const exact =
        data.searchDescriptions === false
          ? `name.ilike.%${q}%`
          : `name.ilike.%${q}%,description.ilike.%${q}%`;
      const lexical =
        (bestMatch ? bestMatchTextFilter(data.q, data.searchDescriptions !== false) : undefined) ??
        exact;
      query = structuredMatch
        ? query
            .or(lexical, { referencedTable: "match_text" })
            .or(structuredMatch, { referencedTable: "match_facts" })
            .or("match_text.not.is.null,match_facts.not.is.null")
        : query.or(lexical, { referencedTable: "products" });
    }
    // Regions match the way the landing pages derive them (saved region, else
    // the Idaho city's), so older listings saved as "ID" still count; like
    // radius search, that filter runs after the fetch.
    if (data.region) query = query.eq("classified_listing_details.state", "ID");
    if (data.state && (options.readOnlyProviders || !hasClassifiedRadiusCenter(data)))
      query = query.eq("classified_listing_details.state", data.state);
    if ((options.seoPage || options.publicBrowse) && data.radiusMiles != null) {
      // Keep the exact distance check below. This removes distant rows before
      // the bounded read without excluding alternate state spellings.
      const nearbyCities = classifiedCitiesWithinRadius({ ...data, radiusMiles: data.radiusMiles });
      if (nearbyCities.length && nearbyCities.length <= 60)
        query = query.or(
          nearbyCities.map((city) => `city.ilike.%${escapeFilterValue(city)}%`).join(","),
          { referencedTable: "classified_listing_details" },
        );
    }
    if (data.city && data.radiusMiles == null)
      query = query.ilike("classified_listing_details.city", `%${escapeLikeValue(data.city)}%`);
    if (data.postalCode)
      query = query.ilike(
        "classified_listing_details.postal_code",
        `${escapeLikeValue(data.postalCode)}%`,
      );
    if (data.sellerSlug) {
      const { data: seller } = await client
        .from("seller_storefronts")
        .select("user_id")
        .eq("slug", data.sellerSlug)
        .maybeSingle();
      if (!seller?.user_id) {
        return empty;
      }
      query = query.eq("seller_id", seller.user_id);
    }
    if (data.dealerSlug) {
      const { data: dealer } = await client
        .from("dealer_profiles")
        .select("id")
        .eq("slug", data.dealerSlug)
        .eq("status", "ready")
        .maybeSingle();
      query = query.eq("dealer_id", dealer?.id ?? "00000000-0000-0000-0000-000000000000");
    }
    if (data.condition) {
      const conditions = filterValues(data.condition).filter((value) =>
        conditionValues.includes(value as never),
      );
      const expandedConditions = conditions.includes("new_with_tags")
        ? [...new Set([...conditions, "new_without_tags"])]
        : conditions;
      const [firstCondition, ...otherConditions] = expandedConditions;
      if (firstCondition && otherConditions.length === 0)
        query = query.eq("item_condition", firstCondition as never);
      if (firstCondition && otherConditions.length > 0)
        query = query.in("item_condition", [firstCondition, ...otherConditions] as never);
    }
    if (data.fulfillment) {
      const fulfillment = filterValues(data.fulfillment);
      const modes = fulfillment.includes("both")
        ? ["local_pickup", "shipping", "both"]
        : [...fulfillment, "both"];
      if (modes.length > 0) query = applyReferencedFilter(query, "fulfillment_mode", modes);
    }
    if (data.category === "services" && (data.priceMin != null || data.priceMax != null))
      query = query.gt("price_cents", 0);
    if (data.priceMin != null || data.priceMax != null)
      query = query.or(
        "item_details->>priceOnRequest.is.null,item_details->>priceOnRequest.neq.true",
        {
          referencedTable: "classified_listing_details",
        },
      );
    if (data.priceMin != null) query = query.gte("price_cents", Math.round(data.priceMin * 100));
    if (data.priceMax != null) query = query.lte("price_cents", Math.round(data.priceMax * 100));
    if (industrialVehicles) {
      const detailPredicates = (fields: typeof commercialTruckFields) =>
        Object.entries(fields).flatMap(([field, values]) =>
          values.map((value) => `${field}.ilike.${value}`),
        );
      query = query
        .eq("industrial_category.categories.slug", "industrial")
        .or(detailPredicates(commercialTruckFields).join(","), {
          referencedTable: "commercial_details",
        })
        .or(
          [
            ...detailPredicates(industrialVehicleFields),
            "vehicle_make.like._*",
            "vehicle_model.like._*",
            "vehicle_year.not.is.null",
          ].join(","),
          { referencedTable: "industrial_details" },
        )
        .or(industrialVehicleTitlePatterns.map((pattern) => `name.ilike.${pattern}`).join(","), {
          referencedTable: "industrial_title",
        })
        .or(
          "and(industrial_category.is.null,commercial_details.not.is.null),and(industrial_category.not.is.null,or(industrial_details.not.is.null,industrial_title.not.is.null))",
        );
    } else if (data.vehicleSection === "cars") {
      const excludes = Object.entries(commercialTruckFields).map(([field, values]) => {
        const predicates = values.map((value) => `${field}.not.ilike.${value}`);
        return `or(${field}.is.null,and(${predicates.join(",")}))`;
      });
      query = query.or(`and(${excludes.join(",")})`, {
        referencedTable: "classified_listing_details",
      });
    }
    if (data.itemDetailKey && data.itemDetailValue) {
      const allowedKey = /^[A-Za-z][A-Za-z0-9]{0,59}$/.test(data.itemDetailKey)
        ? data.itemDetailKey
        : null;
      if (allowedKey)
        query = query.ilike(
          `classified_listing_details.item_details->>${allowedKey}`,
          `%${escapeLikeValue(data.itemDetailValue)}%`,
        );
    }
    for (const [value, key] of [
      [data.firearmListingType, "listingType"],
      [data.firearmType, "firearmType"],
      [data.firearmBrand, "brand"],
      [data.firearmAccessoryType, "accessoryType"],
    ] as const) {
      if (value)
        query = query.ilike(
          `classified_listing_details.item_details->>${key}`,
          escapeLikeValue(value),
        );
    }
    if (data.homeTab && data.category === "other-real-estate")
      query = applyReferencedFilter(query, "home_mode", [data.homeTab]);
    for (const [value, column] of [[data.homePropertyType, "home_property_type"]] as const) {
      const values = filterValues(value);
      if (values.length > 0) query = applyReferencedFilter(query, column, values);
    }
    if (data.homeBedroomsMin != null)
      query = query.gte("classified_listing_details.home_bedrooms", data.homeBedroomsMin);
    if (data.homeBedroomsMax != null)
      query = query.lte("classified_listing_details.home_bedrooms", data.homeBedroomsMax);
    if (data.homeBathroomsMin != null)
      query = query.gte("classified_listing_details.home_bathrooms", data.homeBathroomsMin);
    if (data.homeSquareFeetMin != null)
      query = query.gte("classified_listing_details.home_square_feet", data.homeSquareFeetMin);
    if (data.homeYearBuiltMin != null)
      query = query.gte("classified_listing_details.home_year_built", data.homeYearBuiltMin);
    if (data.homeAcresMin != null)
      query = query.gte("classified_listing_details.home_acres", data.homeAcresMin);
    for (const [value, column] of [
      [data.homeHeating, "home_heating"],
      [data.homeCooling, "home_cooling"],
      [data.homeGarageParking, "home_garage_parking"],
      [data.homeYard, "home_yard"],
      [data.homeSchoolDistrict, "home_school_district"],
      [
        data.homeLeaseLength
          ?.split("||")
          .map((item) => item.match(/\d+/)?.[0] ?? item)
          .join("||"),
        "home_lease_length",
      ],
      [data.homeAvailable, "home_available"],
      [data.homePetsPolicy, "home_pets_policy"],
      [data.homeSmokingPolicy, "home_smoking_policy"],
    ] as const) {
      if (value) query = applyReferencedContainsAny(query, column, value);
    }
    for (const [value, column] of [
      [data.jobCategory, "job_category"],
      [data.jobPayType, "job_pay_type"],
      [data.jobEmploymentType, "job_employment_type"],
    ] as const) {
      const values = filterValues(value);
      if (values.length > 0) query = applyReferencedFilter(query, column, values);
    }
    if (data.jobEmployer)
      query = applyReferencedContains(query, "job_employer_name", data.jobEmployer);
    if (data.jobExperience)
      query = applyReferencedContains(query, "job_experience_required", data.jobExperience);
    if (data.jobEducation)
      query = applyReferencedContains(query, "job_education_level", data.jobEducation);
    if (data.jobPayMin != null)
      query = query.gte("classified_listing_details.job_pay_max", data.jobPayMin);
    if (data.jobPayMax != null)
      query = query.lte("classified_listing_details.job_pay_min", data.jobPayMax);
    if (data.serviceSubcategory)
      query = applyReferencedContains(query, "service_subcategory", data.serviceSubcategory);
    if (data.serviceArea) query = applyReferencedContains(query, "service_area", data.serviceArea);
    if (data.serviceAvailability)
      query = applyReferencedContains(query, "service_availability", data.serviceAvailability);
    if (data.serviceLicenseRequired)
      query = query.not("classified_listing_details.service_license_number", "is", null);
    if (data.hasPhotos) query = query.gt("public_media_count", 0);
    const createdAfter = postedSince(data.postedWithin);
    if (createdAfter) query = query.gte("created_at", createdAfter);
    const rvSearch = data.category === "rvs-campers";
    if (rvSearch) {
      const makes = filterValues(data.make).map(rvMakeKey);
      if (makes.length) query = applyReferencedFilter(query, "rv_make_key", makes);
      for (const { key, column, op } of rvSpecFilters) {
        if (data[key] != null)
          query = query.filter(`classified_listing_details.${column}`, op, data[key]);
      }
    }
    const flexibleVehicleSearch =
      rvSearch ||
      data.vehicleSection === "commercial" ||
      data.powersportsOnly ||
      isPowersportsCategory(data.category);
    for (const [value, column, looseCase] of [
      [rvSearch ? undefined : data.make, "vehicle_make", flexibleVehicleSearch],
      [data.model, "vehicle_model", flexibleVehicleSearch],
      [data.trim, "vehicle_trim", true],
    ] as const) {
      const values = filterValues(value);
      if (values.length === 1 && looseCase)
        query = query.ilike(`classified_listing_details.${column}`, escapeLikeValue(values[0]!));
      else if (values.length) query = applyReferencedFilter(query, column, values);
    }
    if (data.powersportsType)
      query = query.ilike(
        "classified_listing_details.item_details->>itemType",
        escapeLikeValue(data.powersportsType),
      );
    if (data.powersportsSubtype)
      query = query.ilike(
        "classified_listing_details.item_details->>powersportsSubtype",
        escapeLikeValue(data.powersportsSubtype),
      );
    if (data.engineCcMin != null)
      query = query.filter(
        "classified_listing_details.powersports_engine_cc",
        "gte",
        data.engineCcMin,
      );
    if (data.engineCcMax != null)
      query = query.filter(
        "classified_listing_details.powersports_engine_cc",
        "lte",
        data.engineCcMax,
      );
    if (data.engineHoursMax != null)
      query = query.filter(
        "classified_listing_details.powersports_engine_hours",
        "lte",
        data.engineHoursMax,
      );
    if (data.seatsMin != null)
      query = query.filter("classified_listing_details.powersports_seats", "gte", data.seatsMin);
    if (data.yearMin != null)
      query = query.gte("classified_listing_details.vehicle_year", data.yearMin);
    if (data.yearMax != null)
      query = query.lte("classified_listing_details.vehicle_year", data.yearMax);
    if (data.mileageMax != null)
      query = query.lte("classified_listing_details.vehicle_mileage", data.mileageMax);
    for (const [value, column] of [
      [data.bodyStyle, "classified_listing_details.vehicle_body_style"],
      [data.transmission, "classified_listing_details.vehicle_transmission"],
      [data.drivetrain, "classified_listing_details.vehicle_drivetrain"],
      [data.fuelType, "classified_listing_details.vehicle_fuel_type"],
      [data.exteriorColor, "classified_listing_details.vehicle_exterior_color"],
      [data.titleStatus, "classified_listing_details.vehicle_title_status"],
    ] as const) {
      const values = filterValues(value);
      if (values.length > 0)
        query = applyReferencedFilter(
          query,
          column.replace("classified_listing_details.", ""),
          values,
        );
    }
    for (const [value, column] of [
      [data.petSubcategory, "pet_subcategory"],
      [data.petSpecies, "pet_species"],
      [data.petBreed, "pet_breed"],
      [data.petPlacementType, "pet_placement_type"],
      [data.petOfferedBy, "pet_offered_by"],
      [data.petSex, "pet_sex"],
      [data.petHypoallergenic, "pet_hypoallergenic"],
      [data.petVaccinated, "pet_vaccinated"],
      [data.petSpayedNeutered, "pet_spayed_neutered"],
      [data.petMicrochipped, "pet_microchipped"],
      [data.petRecordsAvailable, "pet_records_available"],
      [data.petGoodWithKids, "pet_good_with_kids"],
      [data.petGoodWithDogs, "pet_good_with_dogs"],
      [data.petGoodWithCats, "pet_good_with_cats"],
      [data.petIndoorOutdoor, "pet_indoor_outdoor"],
    ] as const) {
      const values = filterValues(value);
      if (values.length > 0) query = applyReferencedFilter(query, column, values);
    }
    if (data.petAge) query = applyReferencedContains(query, "pet_age", data.petAge);

    // Featured listings always appear before standard results. Within each
    // group, the selected browse sort still applies.
    query = query.order("catalog_is_featured", { ascending: false });
    switch (data.sort) {
      case "price_low":
        query =
          data.category === "jobs"
            ? query.order("job_pay_min", {
                ascending: true,
                nullsFirst: false,
                referencedTable: "classified_listing_details",
              })
            : query.order("price_cents", { ascending: true });
        break;
      case "price_high":
        query =
          data.category === "jobs"
            ? query.order("job_pay_min", {
                ascending: false,
                nullsFirst: false,
                referencedTable: "classified_listing_details",
              })
            : query.order("price_cents", { ascending: false });
        break;
      case "mileage_low":
        query = query.order("vehicle_mileage", {
          ascending: true,
          nullsFirst: false,
          referencedTable: "classified_listing_details",
        });
        query = query.order("created_at", { ascending: false });
        break;
      default:
        break;
    }
    // Browse cards use one cover. Avoid transferring every photo for every
    // native row in the merged window, while detail reads retain their gallery.
    if (!options.unfilteredCountOnly)
      query = query
        .order("position", { ascending: true, referencedTable: "listing_media" })
        .limit(1, { referencedTable: "listing_media" });

    const [
      adzuna,
      mashvisor,
      openWebNinja,
      openWebNinjaConfig,
      marketCheck,
      rescueGroups,
      directoryAdapter,
      merchandise,
      dealerFeed,
    ] = await measure("adapterImports", () =>
      Promise.all([
        import("./adzuna-listings.server"),
        import("./mashvisor-listings.server"),
        import("./openwebninja-listings.server"),
        import("./openwebninja.server"),
        import("./marketcheck.server"),
        import("./rescuegroups.server"),
        import("./service-directory-contract"),
        import("./avantlink-listings.server"),
        import("./dealer-feed.server"),
      ]),
    );
    const providerData = bestMatch ? { ...data, q: undefined } : data;
    const includeAdzuna = !bestMatch && !saleFeed && adzuna.canIncludeAdzuna(data);
    const includeMashvisor = mashvisor.canIncludeMashvisor(data);
    const includeOpenWebNinja = openWebNinja.canIncludeOpenWebNinja(data);
    const openWebNinjaEnabled =
      includeOpenWebNinja &&
      (options.readOnlyProviders || openWebNinjaConfig.openWebNinjaConfigured());
    const includeMarketCheck = marketCheck.canIncludeMarketCheck(data);
    const includeDealerFeed = dealerFeed.canIncludeDealerFeed(data);
    const includeRescueGroups =
      !bestMatch &&
      rescueGroups.canIncludeRescueGroups(data) &&
      rescueGroups.rescueGroupsConfigured();
    const includeExternalHomes = includeMashvisor || includeOpenWebNinja;
    // Local businesses from the services directory follow members' service
    // listings, paged in the database rather than loaded all at once.
    const includeDirectory = !bestMatch && !saleFeed && directoryAdapter.canIncludeDirectory(data);
    const includeMerchandise =
      !bestMatch && !data.mobileCatalog && merchandise.canIncludeMerchandise(data);
    const from = (page - 1) * pageSize;
    // Pay units are deliberately normalized in `comparableJobPay` (hourly
    // annualized, salary/commission/contract kept in their stated units).
    // A raw SQL order on job_pay_min would put $16/hour beside $16/year and
    // would make page boundaries disagree with the visible sort. Fetch the
    // bounded job result set before applying the same comparator used for
    // preview records so the selected sort is truthful for real listings too.
    const unitAwareJobSort =
      data.category === "jobs" && (data.sort === "price_low" || data.sort === "price_high");
    const mergeBeforePaging =
      bestMatch ||
      options.mobileDiscovery ||
      options.readOnlyHome ||
      includeAdzuna ||
      includeExternalHomes ||
      includeMarketCheck ||
      includeDealerFeed ||
      includeRescueGroups ||
      includeDirectory ||
      includeMerchandise ||
      unitAwareJobSort ||
      data.radiusMiles != null ||
      Boolean(data.region);
    const useNativePrefix = publicNewestPrefix && mergeBeforePaging;
    if (bestMatch) {
      query = query.order("created_at", { ascending: false });
    } else if (!data.sort || data.sort === "newest") {
      query = useNativePrefix
        ? query.order("created_at", { ascending: false })
        : query.order("ranking_at", { ascending: false });
    }
    // Deterministic tiebreaker so paging never repeats or skips a listing.
    query = query.order("id", { ascending: true });
    // Read only the prefix that could contribute to this page.
    const nativeWindow = bestMatch
      ? 1_000
      : useNativePrefix
        ? Math.min(CLASSIFIEDS_MERGE_READ_LIMIT, page * pageSize)
        : CLASSIFIEDS_MERGE_READ_LIMIT;
    const resultRange = mergeBeforePaging
      ? { from: 0, to: nativeWindow - 1 }
      : { from, to: from + pageSize - 1 };
    // Independent reads must not form a provider → database waterfall.
    // Eligibility, provider budget guards, paging and merge ordering stay unchanged.
    let jobsUnavailable = false;
    let providerUnavailable = false;
    function readOptionalSource<T>(stage: string, read: Promise<T>, fallback: T): Promise<T> {
      if (
        !bestMatch &&
        !options.seoPage &&
        (options.readOnlyProviders || data.sellerSlug || data.dealerSlug)
      )
        return read;
      let timer: ReturnType<typeof setTimeout> | undefined;
      // On a cold cache the full dealer candidate read takes longer than the
      // usual provider deadline. Keep Best Match complete while the cache warms.
      const deadlineMs = bestMatch && stage === "dealers" ? 4_500 : 2_000;
      const bounded =
        (bestMatch || options.publicBrowse) && !data.dealerSlug && !data.sellerSlug
          ? Promise.race([
              read,
              new Promise<never>((_, reject) => {
                // Merchandise is read in explicit cache pages; a restored catalog
                // must not be discarded by the two-second single-read deadline.
                timer = setTimeout(
                  () => reject(new Error("Partner inventory is slow.")),
                  stage === "merchandise" ? 15_000 : deadlineMs,
                );
              }),
            ])
          : read;
      const result = bounded
        .catch(() => {
          providerUnavailable = true;
          if (options.publicBrowse && options.timingsMs)
            options.timingsMs[`${stage}-unavailable`] = 0;
          return fallback;
        })
        .finally(() => clearTimeout(timer));
      return options.publicBrowse ? measure(stage, () => result) : result;
    }
    const useMerchandisePrefix =
      includeMerchandise &&
      (useNativePrefix || options.unfilteredCountOnly) &&
      merchandise.canReadMerchandisePrefix(data);
    // The unfiltered page does not need the dealer catalog for filters or
    // aggregator VIN deduplication. A sorted dealer prefix preserves paging.
    const unfilteredNewestPrefix =
      useNativePrefix &&
      Object.entries(data).every(
        ([key, value]) =>
          value == null || value === false || ["page", "sort", "searchDescriptions"].includes(key),
      );
    const useDealerPrefix = unfilteredNewestPrefix && includeDealerFeed && !includeMarketCheck;
    const noDealers: Awaited<ReturnType<typeof dealerFeed.dealerFeedCards>> & { total?: number } = {
      cards: [],
      dealers: [],
      rvCatalogCards: [],
    };
    const noMerchandise: { cards: ClassifiedCard[]; limited: boolean; total?: number } = {
      cards: [],
      limited: false,
    };
    const [
      native,
      jobCards,
      homeCards,
      aggregatedVehicles,
      petCards,
      merchandiseResult,
      everydayMerchandise,
      directVehicles,
    ] = await Promise.all([
      measure("nativeRead", async () => {
        if (options.unfilteredCountOnly) return withCatalogReadDeadline(query.range(0, 0));
        if (unfilteredNewestPrefix && nativeWindow <= 96) {
          const { data: ranked, error } = await withCatalogReadDeadline<{
            data: { ids: string[]; count: number } | null;
            error: { code?: string } | null;
          }>((client as any).rpc("rank_native_browse_ids", { p_limit: nativeWindow }));
          if (!error && ranked) {
            if (!ranked.ids.length) return { data: [], count: ranked.count, error: null };
            const selected = await withCatalogReadDeadline(
              query
                .setHeader("Prefer", "")
                .in("id", ranked.ids)
                .range(0, ranked.ids.length - 1),
            );
            return { ...selected, count: ranked.count };
          }
          // Keep the existing read during rollout until PostgREST sees the RPC.
          if (error?.code !== "PGRST202") {
            return {
              data: null,
              count: null,
              error: new Error("The newest public listings could not be ranked."),
            };
          }
        }
        if (
          !mergeBeforePaging ||
          bestMatch ||
          (useNativePrefix && nativeWindow <= 1_000) ||
          options.readOnlyHome ||
          options.includeExactCount === false
        ) {
          return withCatalogReadDeadline(query.range(resultRange.from, resultRange.to));
        }
        // The merged window spans several large but individually bounded reads.
        return withCatalogReadDeadline(async (signal) => {
          // PostgREST caps each response at 1,000 rows even when asked for more.
          // Read the existing bounded window before sorting and slicing it.
          const batchSize = 1_000;
          const first = await query
            .abortSignal(signal)
            .retry(false)
            .range(0, batchSize - 1);
          if (first.error || !first.data?.length) return first;

          const rows = [...first.data];
          const end = Math.min(first.count ?? nativeWindow, nativeWindow);
          // The first response already supplied the exact count for the window.
          query.setHeader("Prefer", "");
          for (let offset = rows.length; offset < end;) {
            const next = await query.range(offset, Math.min(offset + batchSize, end) - 1);
            if (next.error) return { ...first, data: rows, error: next.error };
            if (!next.data?.length) break;
            rows.push(...next.data);
            offset += next.data.length;
          }
          return { ...first, data: rows };
        }, 16_000);
      }),
      includeAdzuna
        ? readOptionalSource(
            "jobs",
            adzuna.adzunaCards(
              (options.publicBrowse || options.unfilteredCountOnly) &&
                !data.state &&
                !data.city &&
                !data.postalCode &&
                data.latitude == null
                ? { ...data, state: "ID" }
                : data,
              (status) => {
                jobsUnavailable = status !== "ok";
              },
              {
                cacheOnly: options.readOnlyProviders || (options.publicBrowse && !data.postalCode),
                omitLogos:
                  options.unfilteredCountOnly || (options.publicBrowse && !data.postalCode),
              },
            ),
            [],
          )
        : [],
      options.unfilteredCountOnly
        ? openWebNinja.openWebNinjaCards({ category: "other-real-estate", state: "ID" })
        : openWebNinjaEnabled
          ? readOptionalSource("homes", openWebNinja.openWebNinjaCards(providerData), [])
          : includeMashvisor
            ? readOptionalSource("homes", mashvisor.mashvisorCards(providerData), [])
            : [],
      options.unfilteredCountOnly
        ? marketCheck.cachedRegionalMarketCheckCards().then(({ all }) => all)
        : includeMarketCheck
          ? readOptionalSource(
              "vehicles",
              measure("vehicleRead", async () =>
                marketCheck.marketCheckCards(providerData, {
                  preparedHomeCache: await preparedHomeCache,
                  cacheOnly:
                    options.publicBrowse || options.readOnlyHome || options.readOnlyProviders,
                  shareStateCache: options.publicBrowse,
                  scopeToState: options.seoPage === true && Boolean(data.state),
                }),
              ),
              [],
            )
          : [],
      includeRescueGroups
        ? readOptionalSource(
            "pets",
            rescueGroups.rescueGroupsCards(data, {
              cacheOnly: options.publicBrowse || options.readOnlyProviders,
            }),
            [],
          )
        : [],
      includeMerchandise
        ? readOptionalSource<typeof noMerchandise>(
            "merchandise",
            useMerchandisePrefix
              ? options.unfilteredCountOnly
                ? merchandise.merchandiseCatalogTotal()
                : merchandise.browseMerchandisePrefix(data, nativeWindow)
              : merchandise.merchandiseCards(data),
            noMerchandise,
          )
        : noMerchandise,
      includeMerchandise && !useMerchandisePrefix && merchandise.canIncludeEverydayMerchandise(data)
        ? readOptionalSource("ordinaryMerchandise", merchandise.everydayMerchandiseCards(data), [])
        : [],
      includeDealerFeed
        ? readOptionalSource<typeof noDealers>(
            "dealers",
            useDealerPrefix
              ? dealerFeed.dealerFeedBrowsePrefix(nativeWindow)
              : dealerFeed.dealerFeedCards(providerData, options.publicBrowse || bestMatch),
            noDealers,
          )
        : noDealers,
    ]);
    const externalVehicles = (await import("./dealer-feed-contract")).mergeDealerFeedVehicles(
      directVehicles.cards,
      aggregatedVehicles,
      directVehicles.dealers,
    );
    const { data: rows, count, error } = native;
    const matchesRegion = (listing: ClassifiedCard) =>
      (!data.region || regionOfListing(listing) === data.region) &&
      (!options.readOnlyProviders || !data.state || listing.state === data.state);
    const externalJobs = jobCards.filter(matchesRegion);
    const externalHomes = homeCards.filter(matchesRegion);
    // Rescue cards already apply the state rule (Idaho keeps border-area
    // rescues its search centers found), so only the region applies here.
    const externalPets = petCards.filter(
      (listing) => !data.region || regionOfListing(listing) === data.region,
    );
    if (error) console.error("browseClassifieds native read failed", error.message);

    const visibleRows = (rows ?? []).filter(
      (row) => !isReleaseQaListing(row as unknown as Record<string, unknown>),
    );
    const externalListings = [
      ...externalJobs,
      ...externalHomes,
      ...externalVehicles.filter(matchesRegion),
      ...externalPets,
      ...merchandise
        .mergeMerchandiseCards(merchandiseResult.cards, everydayMerchandise)
        .filter(matchesRegion),
    ];
    // Unreturned retailer rows still count toward pagination. They cannot
    // outrank the complete prefix for this page.
    const remainingMerchandise =
      merchandiseResult.total == null
        ? 0
        : merchandiseResult.total - merchandiseResult.cards.length;
    const incomplete = Boolean(error) || jobsUnavailable || providerUnavailable;
    const limitedResults =
      merchandiseResult.limited ||
      (mergeBeforePaging &&
        (count ?? 0) > (useNativePrefix ? CLASSIFIEDS_MERGE_READ_LIMIT : (rows?.length ?? 0)));
    if (options.unfilteredCountOnly) {
      return {
        ...empty,
        total:
          (count ?? 0) +
          new Set(externalListings.map((listing) => listing.id)).size +
          remainingMerchandise,
        incomplete: incomplete || count == null,
        limitedResults,
      };
    }
    // Keep cover paths separate until after filtering and paging.
    const coverPathById = new Map(
      visibleRows.map((row) => {
        const record = row as unknown as Record<string, unknown>;
        return [record["id"] as string, sortedMedia(record)[0]] as const;
      }),
    );
    const listings = visibleRows
      .map((row) => toCard(row as unknown as Record<string, unknown>, new Map()))
      .filter((listing) =>
        isWithinClassifiedRadius({
          city: data.city,
          cityState: data.state,
          listingCity: listing.city,
          listingState: listing.state,
          latitude: data.latitude,
          longitude: data.longitude,
          radiusMiles: data.radiusMiles,
        }),
      )
      .filter((listing) => !data.region || regionOfListing(listing) === data.region);
    const motorCategory = data.category
      ? classifiedCategories.find((category) => category.slug === data.category)?.group === "motors"
      : false;
    const mockSource = industrialVehicles
      ? [...mockVehicleListings, ...mockClassifiedListings]
      : data.group === "motors" || data.group === "recreational" || motorCategory
        ? mockVehicleListings
        : mockClassifiedListings;
    // Preview fixtures are useful on public browse/homepage routes, but they
    // must never appear in scoped seller or dealership inventory. A storefront
    // represents one persisted owner/source and showing unrelated fixtures
    // makes a newly created dealership look like it owns the marketplace.
    const scopedToOwner = Boolean(data.dealerSlug || data.sellerSlug);
    const mockListings =
      SHOW_PUBLIC_PREVIEW_FIXTURES && page === 1 && !scopedToOwner
        ? mockSource
            .filter((listing) => mockMatches(listing, data))
            .filter((listing) => {
              // Seeded production rows and preview fixtures can describe the
              // same item. Keep the persisted record as the source of truth so
              // buyers do not see duplicate cards or inflated counts.
              const key = previewListingKey(mockCard(listing));
              return !listings.some((persisted) => previewListingKey(persisted) === key);
            })
            .map(mockCard)
        : [];
    const compareListings = (a: ClassifiedCard, b: ClassifiedCard) => {
      if (data.sort === "price_low" || data.sort === "price_high") {
        if (Boolean(a.externalJob) !== Boolean(b.externalJob)) return a.externalJob ? 1 : -1;
        // Partner cars without a listed price go last, not first as "$0".
        const unpriced = (listing: ClassifiedCard) =>
          listing.priceOnRequest || (Boolean(listing.externalVehicle) && listing.priceCents <= 0);
        if (unpriced(a) !== unpriced(b)) return unpriced(a) ? 1 : -1;
        const aValue = a.job ? comparableJobPay(a.job.payType, a.job.payMin) : a.priceCents;
        const bValue = b.job ? comparableJobPay(b.job.payType, b.job.payMin) : b.priceCents;
        const difference = data.sort === "price_low" ? aValue - bValue : bValue - aValue;
        return difference || a.id.localeCompare(b.id);
      }
      if (data.sort === "mileage_low") {
        const aMileage = a.vehicle?.mileage ?? Number.POSITIVE_INFINITY;
        const bMileage = b.vehicle?.mileage ?? Number.POSITIVE_INFINITY;
        return aMileage - bMileage || a.id.localeCompare(b.id);
      }
      return (
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
        a.id.localeCompare(b.id)
      );
    };
    const featuredListings = listings.filter((listing) => listing.isFeatured).sort(compareListings);
    const standardListings = [
      ...listings.filter((listing) => !listing.isFeatured),
      ...mockListings,
      ...externalListings,
    ].sort(compareListings);
    // Mixed pet searches (no species picked, newest first) alternate species so
    // the newest cats can't crowd dogs and other pets off the first page.
    const mixedPets =
      data.category === "pets" &&
      !data.petSubcategory &&
      !data.petSpecies &&
      (!data.sort || data.sort === "newest");
    if (mixedPets)
      standardListings.splice(0, standardListings.length, ...mixPetSpecies(standardListings));
    const resultLimit =
      data.includeAllMocks && SHOW_PUBLIC_PREVIEW_FIXTURES
        ? Math.max(pageSize, mockSource.length)
        : pageSize;
    const matchingCandidates = [...featuredListings, ...standardListings].filter(
      (card) =>
        (!saleFeed || mobileSaleItem(card)) &&
        (!data.mobileCatalog ||
          matchesLandingCard(card, { priceMin: data.priceMin, priceMax: data.priceMax })),
    );
    const candidates = saleFeed
      ? [...new Map(matchingCandidates.map((card) => [card.id, card])).values()]
      : matchingCandidates;
    const bestMatched = bestMatch
      ? await measure("bestMatch", () => {
          const descriptions = new Map(
            visibleRows.map((row) => {
              const record = row as unknown as { id: string; products?: { description?: string } };
              return [record.id, record.products?.description] as const;
            }),
          );
          const baseline = rankBestMatch(
            candidates.filter((card) =>
              matchesLandingCard(
                coverPathById.get(card.id)
                  ? { ...card, imageUrl: coverPathById.get(card.id)! }
                  : card,
                providerData,
              ),
            ),
            data,
            {
              description: (id) => descriptions.get(id),
              hasPhoto: (id) => (coverPathById.get(id) ? true : undefined),
            },
          );
          const challenger =
            incomplete || limitedResults || providerUnavailable ? undefined : bestMatchHumanModel();
          return rerankHumanBestMatch(baseline, data, challenger);
        })
      : undefined;
    const orderedListings =
      bestMatched?.listings ??
      (options.mobileDiscovery
        ? mixMobileSaleFeed(candidates, options.preferredIds, from + resultLimit)
        : candidates);
    const nativePage = mergeBeforePaging
      ? orderedListings.slice(from, from + resultLimit)
      : orderedListings.slice(0, resultLimit);
    const remainingDealers =
      directVehicles.total == null ? 0 : directVehicles.total - directVehicles.cards.length;
    const orderedTotal =
      orderedListings.length +
      remainingMerchandise +
      remainingDealers +
      (useNativePrefix
        ? Math.max(
            0,
            Math.min(count ?? listings.length, CLASSIFIEDS_MERGE_READ_LIMIT) - listings.length,
          )
        : 0);
    const directory = includeDirectory
      ? await readOptionalSource(
          "directory",
          (await import("./service-directory.server")).directoryCards(
            data,
            Math.max(0, from - orderedTotal),
            resultLimit - nativePage.length,
            {
              failOnError: true,
              signal: options.publicBrowse ? AbortSignal.timeout(1_800) : undefined,
            },
          ),
          { cards: [], total: 0 },
        )
      : { cards: [], total: 0 };
    const pageListings = [...nativePage, ...directory.cards];
    const urlByPath = await measure("thumbnailLinks", () =>
      options.publicBrowse
        ? new Map<string, string>()
        : signListingThumbnails(
            pageListings.flatMap((listing) => {
              const cover = coverPathById.get(listing.id);
              return cover ? [cover] : [];
            }),
          ),
    );
    let combinedListings = await Promise.all(
      pageListings.map(async (listing) => {
        const cover = coverPathById.get(listing.id);
        if (!cover) return listing;
        return {
          ...listing,
          imageUrl: options.publicBrowse
            ? nativeListingCoverUrl(listing.id, await listingCoverRevision(cover))
            : (urlByPath.get(cover) ?? null),
        };
      }),
    );
    if (
      options.publicBrowse &&
      !data.postalCode &&
      combinedListings.some((listing) => listing.externalJob)
    ) {
      const { withEmployerLogos } = await import("./employer-logos.server");
      combinedListings = await measure("jobLogos", () =>
        withEmployerLogos(combinedListings, { cacheOnly: true }),
      );
    }
    const nativePageIds = combinedListings
      .filter(
        (listing) =>
          !listing.externalJob &&
          !listing.externalHome &&
          !listing.externalVehicle &&
          !listing.externalMerchandise &&
          !listing.directory,
      )
      .map((listing) => listing.id);
    if (!options.readOnlyProviders && nativePageIds.length > 0) {
      void import("@/integrations/supabase/client.server")
        .then(({ supabaseAdmin }) =>
          (supabaseAdmin as any).rpc("record_classified_listing_impressions", {
            _listing_ids: nativePageIds,
          }),
        )
        .catch(() => undefined);
    }
    return {
      ...((data.group === "recreational" ||
        data.powersportsOnly ||
        isPowersportsCategory(data.category)) && {
        powersportsCatalog: powersportsCatalogOptions(orderedListings),
      }),
      ...(data.category === "rvs-campers" && {
        rvCatalog: rvCatalogOptions([...orderedListings, ...directVehicles.rvCatalogCards]),
      }),
      listings: options.selectHomePhotos
        ? await measure("leadPhotos", async () =>
            (await import("./homepage-photo-selection.server")).selectHomepagePhotoCards(
              combinedListings,
            ),
          )
        : combinedListings,
      incomplete: incomplete || providerUnavailable,
      bestMatchAvailable,
      bestMatchModel: bestMatched?.modelVersion,
      // Only advertise cards that can actually be reached. In-memory filters
      // and merged ranking cannot page native rows outside the fixed window.
      // The directory remains independently database-paged after that window.
      total:
        (mergeBeforePaging
          ? options.mobileDiscovery
            ? candidates.length
            : orderedTotal
          : (count ?? listings.length) + mockListings.length) + directory.total,
      page,
      pageSize: pageSize,
      limitedResults,
    };
  }
}

export const getClassifiedListing = createServerFn({ method: "GET" })
  .validator((input: { id: string; recordView?: boolean }) => ({
    id: String(input.id).slice(0, 200),
    recordView: input.recordView !== false,
  }))
  .handler(async ({ data }): Promise<ClassifiedDetail | null> => {
    if (data.id.startsWith("avantlink-")) {
      const { merchandiseDetail } = await import("./avantlink-listings.server");
      const listing = await merchandiseDetail(data.id);
      if (!listing || !isOrdinaryRetailProduct(listing)) return listing;
      const catalog = await import("./retail-comparison.server")
        .then(({ savedRetailProducts }) => savedRetailProducts())
        .catch(() => null);
      const retail = catalog?.get(listing.id);
      return {
        ...listing,
        retailProduct: retail?.product,
        retailComparison: retail?.comparison,
      };
    }
    // Local businesses from the services directory open on the service page.
    if (data.id.startsWith("fsq-")) {
      const { directoryDetail } = await import("./service-directory.server");
      return directoryDetail(data.id);
    }
    // Partner jobs (Adzuna) open on the same job page design as Bluebird jobs.
    if (data.id.startsWith("adzuna-")) {
      const { adzunaDetail } = await import("./adzuna-listings.server");
      return adzunaDetail(data.id);
    }
    if (data.id.startsWith("mashvisor-")) {
      const { mashvisorDetail } = await import("./mashvisor-listings.server");
      return mashvisorDetail(data.id);
    }
    if (data.id.startsWith("openwebninja-")) {
      const { openWebNinjaDetail } = await import("./openwebninja-listings.server");
      return openWebNinjaDetail(data.id);
    }
    if (data.id.startsWith("rescuegroups-")) {
      const { rescueGroupsDetail } = await import("./rescuegroups.server");
      return rescueGroupsDetail(data.id);
    }
    if (data.id.startsWith("dealerfeed-")) {
      return (await import("./dealer-feed.server")).dealerFeedDetail(data.id);
    }
    if (data.id.startsWith("marketcheck-")) {
      const { marketCheckDetail } = await import("./marketcheck.server");
      return marketCheckDetail(data.id);
    }
    const mockListing = [...mockClassifiedListings, ...mockVehicleListings].find(
      (listing) => listing.id === data.id,
    );
    if (mockListing && SHOW_PUBLIC_PREVIEW_FIXTURES) return mockDetail(mockListing);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.id))
      return null;

    const client = publicServerClient();
    const { data: row, error } = await withCatalogReadDeadline((signal) =>
      client
        .from("asks")
        .select(LISTING_SELECT)
        .eq("id", data.id)
        .eq("status", "active")
        .eq("is_demo", false)
        .not("approved_at", "is", null)
        .gt("expires_at", new Date().toISOString())
        .eq("products.status", "published")
        .abortSignal(signal)
        .retry(false)
        .maybeSingle(),
    );

    if (error) {
      console.error("getClassifiedListing failed", error.message);
      throw new Error("This listing is temporarily unavailable. Please try again.");
    }
    if (!row || isReleaseQaListing(row as unknown as Record<string, unknown>)) return null;

    const record = row as unknown as Record<string, unknown>;
    if (data.recordView)
      void import("@/integrations/supabase/client.server")
        .then(({ supabaseAdmin }) =>
          (supabaseAdmin as any).rpc("record_classified_listing_view", { _listing_id: data.id }),
        )
        .catch(() => undefined);
    const detail = await buildClassifiedDetail(record, client, { includeContact: true });
    const originalListing = detail ? await importedOriginalListing(data.id) : null;
    return detail && originalListing ? { ...detail, originalListing } : detail;
  });

/** The Vinted or Whatnot listing a published import came from, if any. */
async function importedOriginalListing(listingId: string): Promise<OriginalListing | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as any)
    .from("fb_marketplace_import_items")
    .select("source_url")
    .eq("listing_id", listingId)
    .or("source_url.ilike.%vinted.%,source_url.ilike.%whatnot.com%")
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return originalListingFor(data?.source_url);
}

/** How long a sold or expired listing keeps its read-only archive page. */
export const ENDED_LISTING_RETENTION_DAYS = 60;

/**
 * A listing that sold or expired keeps its page for a while, so links and
 * search results still land somewhere useful: the details and photos, a
 * banner saying it has ended, and similar live listings. Listings a seller
 * or moderator took down (without marking them sold) are never shown here;
 * they receive the unavailable page right away.
 * Contact details are left out, since the seller is no longer taking offers.
 */
export const getEndedClassifiedListing = createServerFn({ method: "GET" })
  .validator((input: { id: string }) => ({ id: String(input.id).slice(0, 64) }))
  .handler(async ({ data }): Promise<ClassifiedDetail | null> => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.id))
      return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await withCatalogReadDeadline((signal) =>
      supabaseAdmin
        .from("asks")
        .select(`${LISTING_SELECT}, status, updated_at`)
        .eq("id", data.id)
        // "matched" is an old checkout state Bluebird's direct-contact sales
        // never reach; those rows are test data, so they remain unavailable.
        .in("status", ["active", "expired", "cancelled"])
        .eq("is_demo", false)
        .not("approved_at", "is", null)
        .eq("products.status", "published")
        .abortSignal(signal)
        .retry(false)
        .maybeSingle(),
    );
    if (error) {
      console.error("getEndedClassifiedListing failed", error.message);
      throw new Error("This listing is temporarily unavailable. Please try again.");
    }
    if (!row || isReleaseQaListing(row as unknown as Record<string, unknown>)) return null;

    const record = row as unknown as Record<string, unknown>;
    const status = record["status"] as string;
    const expiresAt = record["expires_at"] as string;
    // A cancelled listing only counts as ended if the seller marked it sold;
    // a plain take-down remains unavailable. Read on its own so the page
    // still works while the sold_at migration is pending.
    let soldAt: string | null = null;
    if (status === "cancelled") {
      const { data: soldRow, error: soldError } = await withCatalogReadDeadline((signal) =>
        supabaseAdmin
          .from("asks")
          .select("sold_at")
          .eq("id", data.id)
          .abortSignal(signal)
          .retry(false)
          .maybeSingle(),
      );
      if (soldError && soldError.code !== "42703")
        throw new Error("This listing is temporarily unavailable. Please try again.");
      soldAt = soldRow?.sold_at ?? null;
    }
    const ended = soldAt
      ? { reason: "sold" as const, endedAt: soldAt }
      : status !== "cancelled" && (status === "expired" || Date.parse(expiresAt) <= Date.now())
        ? { reason: "expired" as const, endedAt: expiresAt }
        : null;
    if (!ended) return null;
    const retainedUntil = Date.parse(ended.endedAt) + ENDED_LISTING_RETENTION_DAYS * 86_400_000;
    if (!(retainedUntil > Date.now())) return null;

    const detail = await buildClassifiedDetail(record, publicServerClient(), {
      includeContact: false,
    });
    return { ...detail, ended };
  });

export type SoldCard = ClassifiedCard & { soldAt: string };

/**
 * Listings their sellers marked sold in the last ENDED_LISTING_RETENTION_DAYS
 * days, newest sale first, for the landing pages' Recently sold section.
 * Only seller-marked sales count: never take-downs, and not the old
 * "matched" checkout state, which Bluebird's direct-contact sales never use.
 */
export const getRecentlySoldListings = createServerFn({ method: "GET" })
  .validator(
    (input: {
      category?: string;
      city?: string;
      state?: string;
      region?: string;
      radiusMiles?: number;
      make?: string;
      model?: string;
      limit?: number;
    }) => ({
      category: input?.category ? String(input.category).slice(0, 60) : undefined,
      city: input?.city ? String(input.city).slice(0, 80) : undefined,
      state: input?.state ? String(input.state).slice(0, 2).toUpperCase() : undefined,
      region: input?.region ? String(input.region).slice(0, 80) : undefined,
      radiusMiles:
        input?.radiusMiles != null
          ? Math.min(250, Math.max(0, Number(input.radiusMiles)))
          : undefined,
      make: input?.make ? String(input.make).slice(0, 60) : undefined,
      model: input?.model ? String(input.model).slice(0, 80) : undefined,
      limit: Math.min(24, Math.max(1, Number(input?.limit ?? 8))),
    }),
  )
  .handler(async ({ data }): Promise<SoldCard[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cutoff = new Date(Date.now() - ENDED_LISTING_RETENTION_DAYS * 86_400_000).toISOString();
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("asks")
      .select(`${LISTING_SELECT}, status, updated_at, sold_at`)
      .eq("status", "cancelled")
      .gte("sold_at", cutoff)
      .eq("is_demo", false)
      .not("approved_at", "is", null)
      .eq("products.status", "published")
      .order("sold_at", { ascending: false })
      .limit(300);
    if (error) {
      console.error("getRecentlySoldListings failed", error.message);
      return [];
    }
    const lower = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();
    const matching = ((rows ?? []) as Record<string, unknown>[])
      .filter((row) => !isReleaseQaListing(row))
      .map((row) => ({
        row,
        card: toCard(row, new Map()),
        soldAt: row["sold_at"] as string,
      }))
      .filter(({ card }) => {
        if (data.category && card.categorySlug !== data.category) return false;
        if (data.state && !data.city && lower(card.state) !== lower(data.state)) return false;
        if (data.region && regionOfListing(card) !== data.region) return false;
        if (data.make && lower(card.vehicle?.make) !== lower(data.make)) return false;
        if (data.model && lower(card.vehicle?.model) !== lower(data.model)) return false;
        if (
          data.city &&
          !isWithinClassifiedRadius({
            city: data.city,
            cityState: data.state,
            listingCity: card.city,
            listingState: card.state,
            radiusMiles: data.radiusMiles ?? 25,
          })
        )
          return false;
        return true;
      })
      .sort((a, b) => b.soldAt.localeCompare(a.soldAt))
      .slice(0, data.limit);
    const urlByPath = await signListingThumbnails(
      matching.flatMap(({ row }) => sortedMedia(row).slice(0, 1)),
    );
    return matching.map(({ row, soldAt }) => ({ ...toCard(row, urlByPath), soldAt }));
  });

/** Turns a listing row into the detail page's data: photos, seller and contact options. */
async function buildClassifiedDetail(
  record: Record<string, unknown>,
  client: ReturnType<typeof publicServerClient>,
  { includeContact }: { includeContact: boolean },
): Promise<ClassifiedDetail> {
  const paths = sortedMedia(record);
  const product = record["products"] as { id: string; slug: string; description: string | null };
  const details = record["classified_listing_details"] as Record<string, unknown>;
  const sellerId = record["seller_id"] as string | null;
  const dealer = record["dealer_profiles"] as {
    owner_user_id: string | null;
    phone: string | null;
  } | null;
  const usesDealerInbox =
    dealer?.owner_user_id && dealer.owner_user_id !== sellerId
      ? (
          await (client as any).rpc("has_authorized_dealer_website_inventory", {
            _dealer: record["dealer_id"],
          })
        ).data === true
      : false;
  const contactUserId = usesDealerInbox ? dealer?.owner_user_id : sellerId;
  const noContact = { phone: null, textPhone: null, email: null, allowInternalMessages: false };
  // Photo signing and the seller lookups don't depend on each other.
  const [urlByPath, { data: sellerRow }, sellerContact, { data: managed }] = await Promise.all([
    signListingMedia(paths),
    sellerId
      ? client
          .from("seller_storefronts")
          .select(
            "slug,display_name,bio,avatar_url,payout_verified,rating_average,review_count,member_since",
          )
          .eq("user_id", sellerId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    contactUserId && includeContact
      ? (async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const [{ data: sellerProfile }, { data: sellerAuth }, { data: contactPreferences }] =
            await Promise.all([
              supabaseAdmin
                .from("seller_profiles")
                .select("ship_from_phone")
                .eq("user_id", contactUserId)
                .maybeSingle(),
              supabaseAdmin.auth.admin.getUserById(contactUserId),
              supabaseAdmin
                .from("account_contact_preferences")
                .select(
                  "allow_email,allow_phone,allow_text,show_contact_buttons,allow_internal_messages",
                )
                .eq("user_id", contactUserId)
                .maybeSingle(),
            ]);
          const showButtons = contactPreferences?.show_contact_buttons !== false;
          const phone =
            (usesDealerInbox ? dealer?.phone : null) ?? sellerProfile?.ship_from_phone ?? null;
          return {
            phone: showButtons && contactPreferences?.allow_phone === true ? phone : null,
            textPhone: showButtons && contactPreferences?.allow_text === true ? phone : null,
            email:
              showButtons && contactPreferences?.allow_email !== false
                ? (sellerAuth?.user?.email ?? null)
                : null,
            allowInternalMessages: contactPreferences?.allow_internal_messages !== false,
          };
        })()
      : Promise.resolve(sellerId ? noContact : { ...noContact, allowInternalMessages: true }),
    sellerId
      ? (client as any).rpc("managed_seller_public_status", {
          _user: sellerId,
          _listing: record["id"],
        })
      : Promise.resolve({ data: null }),
  ]);
  const isManaged = managed?.managed === true && !usesDealerInbox;
  const card = toCard(record, urlByPath);
  const { resolveListingBrand } = await import("./listing-brand");
  const catalogProduct = record["products"] as { brands?: { name: string } | null };
  const catalogBrand = resolveListingBrand({
    id: card.id,
    title: card.title,
    description: product.description,
    itemDetails: details["item_details"] as Record<string, unknown> | null,
    catalogBrand: catalogProduct.brands?.name,
    vehicleMake: details["vehicle_make"] as string | null,
    media: record["listing_media"] as { id?: string; position?: number | null }[] | null,
  });

  return {
    ...card,
    ...(catalogBrand ? { catalogBrand } : {}),
    description: product.description,
    postalCode: (details["postal_code"] as string | null) ?? null,
    expiresAt: (record["expires_at"] as string | null) ?? null,
    sellerNote: (record["seller_note"] as string | null) ?? null,
    variantId: record["variant_id"] as string,
    seller: sellerRow
      ? {
          userId: contactUserId ?? undefined,
          slug: sellerRow.slug ?? "",
          displayName: (isManaged ? managed?.username : null) ?? sellerRow.display_name ?? "Seller",
          bio: sellerRow.bio ?? null,
          avatarUrl: sellerRow.avatar_url ?? null,
          payoutVerified: !isManaged && sellerRow.payout_verified === true,
          managedByBluebird: isManaged,
          ratingAverage: sellerRow.rating_average == null ? null : Number(sellerRow.rating_average),
          reviewCount: Number(sellerRow.review_count ?? 0),
          contactPhone: isManaged ? null : sellerContact.phone,
          contactTextPhone: isManaged ? null : sellerContact.textPhone,
          contactEmail: isManaged ? null : sellerContact.email,
          allowInternalMessages: sellerContact.allowInternalMessages,
          ...(sellerRow.member_since
            ? { memberSince: new Date(sellerRow.member_since).getFullYear() }
            : {}),
          sellerType: isManaged
            ? undefined
            : card.dealer
              ? "Dealer"
              : card.service
                ? "Business"
                : "Private seller",
        }
      : null,
    images: paths
      .map((path) => urlByPath.get(path))
      .filter((url): url is string => Boolean(url))
      .map((url) => ({ url, alt: card.title })),
  };
}

export type ClassifiedRelated = {
  fromSeller: ClassifiedCard[];
  similar: ClassifiedCard[];
  moreHomes?: ClassifiedCard[];
};

/**
 * Public inventory for seller and related rails. Nearby matches lead and the
 * same category across the state fills the remaining slots.
 */
export const getRelatedClassifieds = createServerFn({ method: "GET" })
  .validator(
    (input: {
      category?: string;
      region?: string;
      state?: string;
      sellerSlug?: string;
      dealerSlug?: string;
      excludeId: string;
      homeReference?: {
        title: string;
        city: string;
        priceCents: number;
        mode: "buy" | "rent" | "build";
        bedrooms: number | null;
        squareFeet: number | null;
      };
    }) => ({
      homeReference:
        input?.homeReference && ["buy", "rent", "build"].includes(input.homeReference.mode)
          ? {
              title: text(input.homeReference.title, 200) ?? "",
              city: text(input.homeReference.city, 100) ?? "",
              mode: input.homeReference.mode,
              priceCents:
                Number.isFinite(input.homeReference.priceCents) &&
                input.homeReference.priceCents > 0
                  ? input.homeReference.priceCents
                  : 0,
              bedrooms: Number.isFinite(input.homeReference.bedrooms)
                ? input.homeReference.bedrooms
                : null,
              squareFeet: Number.isFinite(input.homeReference.squareFeet)
                ? input.homeReference.squareFeet
                : null,
            }
          : undefined,
      category: text(input?.category, 60),
      region: text(input?.region),
      state: text(input?.state, 2),
      sellerSlug: text(input?.sellerSlug, 100),
      dealerSlug: text(input?.dealerSlug, 100),
      excludeId: String(input?.excludeId ?? "").slice(0, 200),
    }),
  )
  .handler(async ({ data }): Promise<ClassifiedRelated> => {
    if (/^avantlink-\d{1,20}$/.test(data.excludeId)) {
      const { merchandiseRelatedCards } = await import("./avantlink-listings.server");
      return {
        fromSeller: [],
        similar: await merchandiseRelatedCards(data.excludeId, data.category),
      };
    }
    const readCards = async (filters: ClassifiedBrowseInput, pageSize: number) => {
      try {
        const result = await runBrowseClassifieds(
          { ...filters, sort: "newest", page: 1 },
          { readOnlyProviders: true, pageSize, includeExactCount: false },
        );
        return result.listings;
      } catch (error) {
        console.error("Related listing inventory is temporarily unavailable", error);
        return [];
      }
    };
    const sellerFilter = data.dealerSlug
      ? { dealerSlug: data.dealerSlug }
      : data.sellerSlug
        ? { sellerSlug: data.sellerSlug }
        : null;
    const sellerCards = sellerFilter
      ? readCards(sellerFilter, LISTING_PREVIEW_LIMIT + 1)
      : Promise.resolve([]);
    const sellerRail = (cards: ClassifiedCard[]) => listingPreviewCards(cards, [data.excludeId]);

    if (data.category === "other-real-estate" && data.homeReference) {
      const reference = data.homeReference;
      const [seller, homes] = await Promise.all([
        sellerCards,
        readCards(
          { category: data.category, state: data.state || "ID", homeTab: reference.mode },
          192,
        ),
      ]);
      const fromSeller = sellerRail(seller);
      const excludeSeller = new Set(fromSeller.map(({ id }) => id));
      return {
        fromSeller,
        ...homeRecommendationRows(
          {
            id: data.excludeId,
            title: String(reference.title).slice(0, 200),
            city: String(reference.city).slice(0, 100),
            state: data.state || "ID",
            priceCents: Number(reference.priceCents),
            home: {
              mode: reference.mode,
              bedrooms: reference.bedrooms,
              squareFeet: reference.squareFeet,
            },
          },
          homes.filter((row) => !row.isMock && !excludeSeller.has(row.id)),
        ),
      };
    }
    if (!data.category) return { fromSeller: sellerRail(await sellerCards), similar: [] };
    const category = data.category;
    // Room for the current listing and every card already shown in the seller rail.
    const candidateLimit = LISTING_PREVIEW_LIMIT * 2 + 1;
    const [seller, nearby] = await Promise.all([
      sellerCards,
      readCards({ category, region: data.region, state: data.state }, candidateLimit),
    ]);
    const fromSeller = sellerRail(seller);
    const excluded = [data.excludeId, ...fromSeller.map(({ id }) => id)];
    const local = listingPreviewCards(nearby, excluded);
    let similar = local;
    if (local.length < LISTING_PREVIEW_LIMIT && data.region && data.state) {
      const statewide = await readCards({ category, state: data.state }, candidateLimit);
      similar = listingPreviewCards([...local, ...statewide], excluded);
    }
    return { fromSeller, similar };
  });

export type ClassifiedsHome = {
  /** Main-homepage transport only; landing previews retain their full pool. */
  cachedFeedHasMore?: boolean;
  nativeFeedHasMore?: boolean;
  forYouFallback?: ListingCardSummary[];
  /** Nearby-state adoption listings reserved for the default homepage pet row. */
  regionalPets?: ListingCardSummary[];
  onlineMerchandise?: ListingCardSummary[];
  seasonalThemes?: import("./seasonal-listings.ts").SeasonalTheme[];
  totalActive: number;
  categoryCounts: Record<string, number>;
  motors: ListingCardSummary[];
  recent: ListingCardSummary[];
};

export type ClassifiedsHomeLead = {
  inventoryUnavailable?: boolean;
  /** Temporary numeric diagnostics only; no user, query, or credential data. */
  timingsMs?: Record<string, number>;
  totalActive: number;
  categoryCounts: Record<string, number>;
  motors: ListingCardSummary[];
};

/** Background snapshot builder only. Explicit public-visibility predicates
 * replace costly repeated anon RLS joins; no account/evidence data is returned. */
export async function loadNativeHomepageInventory(fullOffset?: number) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const selection = LISTING_SELECT.replace(
    "dealer_profiles(display_name,",
    "dealer_profiles(id,status,agreements_accepted_at,display_name,",
  );
  const { data, error, count } = await withCatalogReadDeadline(
    supabaseAdmin
      .from("asks")
      .select(selection, { count: "exact" })
      .eq("status", "active")
      .eq("is_demo", false)
      .not("approved_at", "is", null)
      .gt("expires_at", new Date().toISOString())
      .eq("products.status", "published")
      .order("catalog_is_featured", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(fullOffset ?? 0, (fullOffset ?? 0) + 999),
  );
  if (error) throw new Error("Native homepage inventory could not be read.");
  const rows = ((data ?? []) as unknown as Record<string, unknown>[]).filter(
    (row) => !isReleaseQaListing(row),
  );
  const categoryCounts: Record<string, number> = {};
  for (const row of rows) {
    const r = row as unknown as Record<string, any>;
    const category = r.products?.categories?.slug ?? "general";
    categoryCounts[category] = (categoryCounts[category] ?? 0) + 1;
  }
  const cards = rows.map((row) => toCard(row, new Map()));
  const selectedIds = new Set(
    (fullOffset === undefined ? selectLandingCoverage(cards, 400) : cards).map((card) => card.id),
  );
  const selected = rows.filter((row) => selectedIds.has(row["id"] as string));
  const pendingDealerIds = [
    ...new Set(
      selected.flatMap((row) => {
        const dealer = row["dealer_profiles"] as {
          id: string;
          status: string;
          agreements_accepted_at: string | null;
        } | null;
        return dealer?.status === "ready" && !dealer.agreements_accepted_at ? [dealer.id] : [];
      }),
    ),
  ];
  const { data: publicPendingDealers } = pendingDealerIds.length
    ? await publicServerClient().from("dealer_profiles").select("id").in("id", pendingDealerIds)
    : { data: [] };
  const authorizedPendingDealers = new Set(publicPendingDealers?.map(({ id }) => id));
  const listings = await Promise.all(
    selected.map(async (row) => {
      const r = { ...row } as unknown as Record<string, any>;
      if (
        r.dealer_profiles?.status !== "ready" ||
        (!r.dealer_profiles.agreements_accepted_at &&
          !authorizedPendingDealers.has(r.dealer_profiles.id))
      )
        r.dealer_profiles = null;
      const card = toCard(r, new Map());
      const cover = sortedMedia(r)[0];
      return {
        ...card,
        imageUrl: cover ? nativeListingCoverUrl(card.id, await listingCoverRevision(cover)) : null,
      };
    }),
  );
  return { listings, total: count ?? rows.length, categoryCounts };
}

async function loadClassifiedsHomeCategoryData() {
  const { shortCache, PUBLIC_PAGE_CACHE_MS } = await import("./short-cache.server");
  return shortCache("classifieds-home-category-data", PUBLIC_PAGE_CACHE_MS, async () => {
    const client = publicServerClient();
    const nowIso = new Date().toISOString();
    const { data: rows } = await withCatalogReadDeadline(
      client
        .from("asks")
        .select(
          "id, products!inner(status, categories!inner(slug)), classified_listing_details!inner(listing_id)",
        )
        .eq("status", "active")
        .eq("is_demo", false)
        .not("approved_at", "is", null)
        .gt("expires_at", nowIso)
        .eq("products.status", "published")
        .limit(1000),
    );

    const categoryCounts: Record<string, number> = {};
    for (const row of (rows ?? []) as Record<string, unknown>[]) {
      const slug = (row["products"] as { categories: { slug: string } | null })?.categories?.slug;
      if (slug) categoryCounts[slug] = (categoryCounts[slug] ?? 0) + 1;
    }
    return { totalActive: (rows ?? []).length, categoryCounts };
  });
}

async function loadClassifiedsHomeMotors() {
  const { shortCache, PUBLIC_PAGE_CACHE_MS } = await import("./short-cache.server");
  return shortCache("classifieds-home-motors", PUBLIC_PAGE_CACHE_MS, async () => {
    const result = await runBrowseClassifieds(
      {
        group: "motors",
        state: "ID",
        sort: "newest",
        page: 1,
      },
      { readOnlyHome: true },
    );
    return result.listings;
  });
}

async function loadClassifiedsHomeLead(): Promise<ClassifiedsHomeLead> {
  // Keep these per-request observations outside cached values. Missing deep
  // stages mean this request reused the cached cars promise, not zero latency.
  const timingsMs: Record<string, number> = {};
  const clock = () => (typeof performance === "undefined" ? Date.now() : performance.now());
  const started = clock();
  const [categoryData, motors] = await Promise.all([
    loadClassifiedsHomeCategoryData().then((value) => {
      timingsMs["countsWait"] = Math.max(0, Math.round(clock() - started));
      return value;
    }),
    loadClassifiedsHomeCarsTrucks(timingsMs, started).then((value) => {
      timingsMs["motorsWait"] = Math.max(0, Math.round(clock() - started));
      return value;
    }),
  ]);
  const summaries = motors.map(listingCardSummary);
  timingsMs["leadTotal"] = Math.max(0, Math.round(clock() - started));
  return { ...categoryData, motors: summaries, timingsMs };
}

async function loadClassifiedsHomeCarsTrucks(
  timingsMs?: Record<string, number>,
  timingOriginMs?: number,
) {
  const { shortCache, PUBLIC_PAGE_CACHE_MS } = await import("./short-cache.server");
  return shortCache("classifieds-home-cars-trucks", PUBLIC_PAGE_CACHE_MS, async () => {
    // Filter before paging: newer parts and trailers must not displace the
    // featured cars/trucks. The broader Motors browser and rows stay intact.
    const result = await runBrowseClassifieds(
      { category: "cars-trucks", state: "ID", sort: "newest", page: 1 },
      {
        prepareHomeVehicleCache: true,
        selectHomePhotos: true,
        readOnlyHome: true,
        includeExactCount: false,
        timingsMs,
        timingOriginMs,
      },
    );
    return result.listings;
  });
}

export const getClassifiedsHomeLead = createServerFn({ method: "GET" }).handler(
  async (): Promise<ClassifiedsHomeLead> => {
    const [{ readHomepageSnapshot }, { homepagePayload }] = await Promise.all([
      import("./homepage-snapshot.server"),
      import("./homepage-snapshot-contract"),
    ]);
    return homepagePayload(await readHomepageSnapshot()).lead;
  },
);

export const getClassifiedsHome = createServerFn({ method: "GET" }).handler(
  async (): Promise<ClassifiedsHome> => {
    const [
      { readHomepageSnapshot },
      { homepagePayload, homepageForYou },
      { initialHomepagePayload, HOMEPAGE_ROW_SIZE },
    ] = await Promise.all([
      import("./homepage-snapshot.server"),
      import("./homepage-snapshot-contract"),
      import("./homepage-initial-payload"),
    ]);
    const snapshot = await readHomepageSnapshot();
    const payload = homepagePayload(snapshot);
    return {
      ...initialHomepagePayload(payload.home, payload.lead, HOMEPAGE_ROW_SIZE),
      forYouFallback: homepageForYou(payload.home, snapshot.popularListingIds),
    };
  },
);

/** Additional homepage cards always read saved inventory, never a provider. */
export const getClassifiedsHomeFeed = createServerFn({ method: "POST" })
  .validator((input: { excludeIds: string[] }) => {
    if (
      !Array.isArray(input?.excludeIds) ||
      input.excludeIds.length > 2000 ||
      input.excludeIds.some((id) => typeof id !== "string" || id.length > 200)
    )
      throw new Error("Invalid homepage continuation.");
    return { excludeIds: input.excludeIds };
  })
  .handler(async ({ data }) => {
    const [{ readHomepageSnapshot }, { homepagePayload }, { homepageFeedPage }] = await Promise.all(
      [
        import("./homepage-snapshot.server"),
        import("./homepage-snapshot-contract"),
        import("./homepage-initial-payload"),
      ],
    );
    return homepageFeedPage(homepagePayload(await readHomepageSnapshot()).home, data.excludeIds);
  });

/** Category previews may be unfiltered or cross a state boundary. Keep their
 * saved candidate pool separate from the Idaho-focused main homepage. */
export const getClassifiedsLandingHome = createServerFn({ method: "GET" }).handler(
  async (): Promise<ClassifiedsHome> => {
    const [{ readHomepageSnapshot }, { homepagePayload }] = await Promise.all([
      import("./homepage-snapshot.server"),
      import("./homepage-snapshot-contract"),
    ]);
    return homepagePayload(await readHomepageSnapshot(), Date.now(), true).home;
  },
);

/** All Items is a curated navigation page. Transport only the rendered rows. */
export const getAllItemsOverview = createServerFn({ method: "GET" }).handler(async () => {
  const [{ readHomepageSnapshot }, { homepagePayload }, { prepareAllItemsOverview }] =
    await Promise.all([
      import("./homepage-snapshot.server"),
      import("./homepage-snapshot-contract"),
      import("./classified-overview"),
    ]);
  const snapshot = await readHomepageSnapshot();
  return prepareAllItemsOverview(homepagePayload(snapshot, Date.now(), true).home);
});

/** Pet previews need species outside the newest browse page. Saved public
 * inventory only; the existing location filters remain authoritative. */
export const getPetLandingInventory = createServerFn({ method: "GET" }).handler(
  async (): Promise<ListingCardSummary[]> => {
    const [{ cachedRescueGroupsCards }, { homepageCard }] = await Promise.all([
      import("./rescuegroups.server"),
      import("./homepage-snapshot-contract"),
    ]);
    return (await cachedRescueGroupsCards()).map(homepageCard);
  },
);

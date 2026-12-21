import { rvHasOdometer, rvSpecRows } from "@/config/recreational-vehicles";
import { brand } from "@/config/brand";
import { IdentityPeek } from "@/components/marketplace/IdentityPeek";
import { CompareToggle } from "@/components/marketplace/Comparison";
import { listingParam } from "@/lib/listing-url";
import { CopyButton } from "@/components/marketplace/CopyButton";
import { ListingGallery } from "@/components/classifieds/ListingGallery";
import { VehiclePrice } from "@/components/dealers/VehiclePrice";
import { VerifiedDealerBadge } from "@/components/dealers/VerifiedDealerBadge";
import { HomePaymentCalculator } from "@/components/listings/HomePaymentCalculator";
import { ListingSellerIdentity } from "@/components/listings/ListingSellerIdentity";
import { gunsComProfile } from "@/config/retailers";
import { homeParkingSummary, readableHomeFacts } from "@/lib/home-facts";
import { homeMapLocation, homePriceCut } from "@/lib/home-shopping";
import { dealerContactPriceLabel } from "@/lib/vehicle-shopping";
import {
  AdminBusinessPerformanceLink,
  ClaimBusinessPanel,
  DetailPage,
  ClaimEmployerPanel,
  FlagListingDialog,
  DetailLink as Link,
  ListingActions,
  ListingCard,
  ListingDetailRuntimeProvider,
  PartnerHomeHeartButton,
  PartnerJobHeartButton,
  PartnerVehicleHeartButton,
  useListingDetailRuntime,
  VehiclePriceInsight,
  WatchHeartButton,
  type ListingDetailRuntime,
} from "./listing-detail-runtime";

import {
  classifiedSubcategoryField,
  classifiedSubcategorySearch,
  fieldsForClassifiedItem,
} from "@/config/classified-item-fields";
import { formatUsd } from "@/config/fees";
import { isPowersportsCategory } from "@/config/powersports";
import { retailSavings } from "@/lib/retail-savings";
import { hasApprovedDealer } from "@/lib/vehicle-shopping";
import {
  ArrowSquareOut,
  Buildings,
  CalendarBlank,
  Car,
  CaretDown,
  CaretRight,
  ChatCircle,
  CheckCircle,
  Clock,
  DeviceMobile,
  EnvelopeSimple,
  Eye,
  FileText,
  Flag,
  Gauge,
  GearSix,
  Globe,
  Heart,
  House,
  Images,
  Info,
  MapPin,
  MapTrifold,
  Palette,
  PawPrint,
  Phone,
  Printer,
  Ruler,
  ShareNetwork,
  ShieldCheck,
  Star,
  Tag,
  Truck,
  Wrench,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { businessForListing } from "@/lib/business-performance";
import { OPEN_CONTACT_EVENT, OPEN_LISTING_MESSAGE_EVENT } from "@/lib/listing-contact-events";

import { EmployerTile, LogoDevCredit } from "@/components/classifieds/ListingCardView";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  adoptionPriceLabel,
  conditionLabels,
  formatClassifiedPrice,
  formatFulfillmentLabel,
  formatJobPay,
  formatMileage,
  homeStatusLabel,
  homeTypeNoun,
  petPlacementLabels,
  placeLabel,
  postedAge,
  vehicleHeadline,
} from "@/lib/classifieds-display";
import type { ClassifiedDetail } from "@/lib/classifieds.functions";
import { canonicalMake, canonicalModel, nearbyPagePath, vehiclePagePath } from "@/lib/place-pages";

const listingTabListClass =
  "flex flex-wrap gap-1 rounded-xl border border-border/80 bg-secondary/55 p-1.5 shadow-inner";

const listingTabClass = (selected: boolean) =>
  `rounded-lg border px-4 py-2.5 text-[12.5px] font-semibold capitalize transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
    selected
      ? "border-primary/25 bg-card text-foreground shadow-sm ring-1 ring-primary/15"
      : "border-transparent text-muted-foreground hover:border-border/80 hover:bg-card/75 hover:text-foreground hover:shadow-sm"
  }`;

function ListingMapEmbed({
  locationQuery,
  title,
  className = "h-[210px]",
}: {
  locationQuery: string;
  title: string;
  className?: string;
}) {
  return (
    <iframe
      title={title}
      src={`https://www.google.com/maps?q=${locationQuery}&output=embed`}
      className={`w-full border-0 ${className}`}
      loading="lazy"
      referrerPolicy="no-referrer-when-downgrade"
    />
  );
}

function SpecIcon({ label }: { label: string }) {
  const specIcons: Record<string, typeof Gauge> = {
    Mileage: Gauge,
    Transmission: GearSix,
    Drivetrain: GearSix,
    Fuel: Wrench,
    Exterior: Palette,
    Title: ShieldCheck,
    VIN: Info,
    Condition: Info,
    Fulfillment: Truck,
  };
  const Icon = specIcons[label] ?? Info;
  return <Icon size={16} weight="duotone" className="text-primary" aria-hidden="true" />;
}

function DetailQuickActions({ listing }: { listing: ClassifiedDetail }) {
  const { photoFirst } = useListingDetailRuntime();
  if (photoFirst) return null;
  return (
    <>
      <CompareToggle listing={listing} compact />
      <CopyButton
        value={`${brand.urls.siteUrl}/listings/${listingParam(listing)}`}
        label="Copy listing link"
      />
    </>
  );
}

function SpecGrid({ rows }: { rows: [string, string][] }) {
  if (rows.length === 0) return null;
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="rounded-2xl border border-border/70 bg-secondary/45 px-3.5 py-3.5"
        >
          <dt className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
            <SpecIcon label={label} />
            {label}
          </dt>
          <dd className="mt-1.5 flex min-w-0 items-center gap-1 text-[13px] font-semibold">
            <span className="min-w-0 break-all">{value}</span>
            {/^(VIN|Stock number|Listing number|Address)$/i.test(label) && (
              <CopyButton value={value} label={`Copy ${label}`} />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function QuickFact({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card px-4 py-3.5">
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        {icon}
        {label}
      </div>
      <p className="mt-1.5 text-[14px] font-semibold">{value}</p>
    </div>
  );
}

/** A listing with no photos: category art (or a partner employer's logo tile). */
function Gallery({ listing }: { listing: ClassifiedDetail }) {
  const { onPhoto, photoFirst } = useListingDetailRuntime();
  if (photoFirst) return null;
  return <ListingGallery listing={listing} onPhoto={(photo) => onPhoto(photo)} />;
}

function SellerCard({ listing }: { listing: ClassifiedDetail }) {
  const { onContact: trackSellerContact, photoFirst } = useListingDetailRuntime();
  const seller = listing.seller;
  if (!seller) return null;
  const contactLinkClass =
    "inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border text-[12px] font-medium transition-colors hover:border-primary hover:bg-primary/5 hover:text-primary";
  return (
    <section className="soft-card p-5 sm:p-6">
      <ListingSellerIdentity
        name={seller.displayName}
        imageUrl={seller.avatarUrl}
        title={
          <IdentityPeek
            name={seller.displayName}
            image={seller.avatarUrl}
            location={[listing.city, listing.state].filter(Boolean).join(", ")}
            bio={seller.bio}
            rating={seller.ratingAverage}
            reviews={seller.reviewCount}
            action={
              <Link to="/sellers/$slug" params={{ slug: seller.slug }}>
                View profile and listings
              </Link>
            }
          />
        }
        subtitle={[listing.city, listing.state].filter(Boolean).join(", ")}
        badge={
          seller.payoutVerified ? (
            <span title="payout identity verified through Bluebird’s payment provider. This does not verify the listing, item condition, ownership, or transaction.">
              <CheckCircle size={15} weight="fill" />
            </span>
          ) : null
        }
      />
      {seller.memberSince ? (
        <p className="mt-3 text-[12px]">
          <span className="font-semibold">On Bluebird since:</span> {seller.memberSince}
        </p>
      ) : null}
      {seller.managedByBluebird && !photoFirst ? (
        <p className="mt-2 text-xs text-muted-foreground">Managed by Bluebird</p>
      ) : null}
      {seller.sellerType ? (
        <p className="mt-1 text-xs text-muted-foreground">{seller.sellerType}</p>
      ) : null}
      <ProfileStrength seller={seller} />
      {listing.dealer ? (
        <div className="mt-4 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-[12px]">
          <p className="font-semibold text-primary">
            Dealer inventory · {listing.dealer.displayName} <VerifiedDealerBadge size={16} />
          </p>
          {listing.dealer.city ? (
            <p className="mt-0.5 text-muted-foreground">
              {[listing.dealer.city, listing.dealer.state].filter(Boolean).join(", ")}
            </p>
          ) : null}
        </div>
      ) : null}
      {listing.dealer?.address && (
        <p className="mt-3 flex items-start gap-1.5 text-[12px] leading-relaxed text-primary">
          <MapPin size={14} weight="fill" className="mt-0.5 shrink-0" />
          {[
            listing.dealer.address,
            listing.dealer.city,
            listing.dealer.state,
            listing.dealer.postalCode,
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
      )}
      {listing.service?.businessAddress && (
        <p className="mt-3 flex items-start gap-1.5 text-[12px] leading-relaxed text-primary">
          <MapPin size={14} weight="fill" className="mt-0.5 shrink-0" />
          {listing.service.businessAddress}
        </p>
      )}
      {listing.service?.licenseNumber && (
        <p className="mt-2 text-[12px] leading-relaxed">
          License # {listing.service.licenseNumber}
          {listing.service.licenseLookupUrl && (
            <>
              {" · "}
              <a
                href={listing.service.licenseLookupUrl}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-primary hover:underline"
              >
                Look up business license
              </a>
            </>
          )}
        </p>
      )}
      {seller.ratingAverage != null && (
        <div className="mt-4 overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm">
          <div
            className="flex flex-wrap items-center justify-center gap-2 px-3 py-3"
            aria-label={`${seller.ratingAverage.toFixed(1)} out of 5 stars from ${seller.reviewCount} reviews`}
          >
            <span className="grid h-6 w-6 place-items-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
              G
            </span>
            <span className="numeric text-[16px] font-bold">{seller.ratingAverage.toFixed(1)}</span>
            <span className="flex items-center gap-0.5 text-brand-warm" aria-hidden="true">
              {Array.from({ length: 5 }, (_, index) => (
                <Star
                  key={index}
                  size={16}
                  weight={index < Math.round(seller.ratingAverage ?? 0) ? "fill" : "regular"}
                />
              ))}
            </span>
            <span className="text-[11px] font-medium text-muted-foreground">
              {seller.reviewCount} review{seller.reviewCount === 1 ? "" : "s"}
            </span>
          </div>
          <div className="bg-primary px-3 py-1.5 text-center text-[11px] font-semibold text-primary-foreground">
            Bluebird Reviews
          </div>
        </div>
      )}
      {listing.ended ? null : (
        <div className="mt-4 border-t border-border/70 pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            Contact seller
          </p>
          {listing.originalListing ? (
            <a
              href={listing.originalListing.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              onClick={() => trackSellerContact("apply_external", listing)}
              className="mt-2 flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary text-[12.5px] font-semibold text-primary-foreground"
            >
              <ChatCircle size={15} aria-hidden="true" /> Message seller
            </a>
          ) : seller.allowInternalMessages !== false && !listing.job ? (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event(OPEN_CONTACT_EVENT))}
              className="mt-2 block w-full rounded-xl border border-border bg-secondary/40 p-3 text-left transition-colors hover:border-primary"
            >
              <span className="block text-[12.5px] italic text-muted-foreground">
                “Hi, is this still available? I would love to learn more.”
              </span>
              <span className="mt-2 flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary text-[12.5px] font-semibold text-primary-foreground">
                <ChatCircle size={15} aria-hidden="true" /> Message seller
              </span>
            </button>
          ) : null}
          <div className="mt-2 grid grid-cols-2 gap-2">
            {seller.contactTextPhone ? (
              <a
                href={`sms:${seller.contactTextPhone}`}
                onClick={() => trackSellerContact("text", listing)}
                className={contactLinkClass}
              >
                <DeviceMobile size={15} aria-hidden="true" /> Text
              </a>
            ) : null}
            {seller.contactPhone ? (
              <a
                href={`tel:${seller.contactPhone}`}
                onClick={() => trackSellerContact("call", listing)}
                className={contactLinkClass}
              >
                <Phone size={15} aria-hidden="true" /> Call
              </a>
            ) : null}
            {seller.contactEmail ? (
              <a
                href={`mailto:${seller.contactEmail}?subject=${encodeURIComponent(listing.title)}`}
                onClick={() => trackSellerContact("email", listing)}
                className={contactLinkClass}
              >
                <EnvelopeSimple size={15} aria-hidden="true" /> Email
              </a>
            ) : null}
            {listing.dealer?.website ? (
              <a
                href={
                  /^https?:\/\//i.test(listing.dealer.website)
                    ? listing.dealer.website
                    : `https://${listing.dealer.website}`
                }
                target="_blank"
                rel="noreferrer"
                className={contactLinkClass}
              >
                <Globe size={15} aria-hidden="true" /> Website
              </a>
            ) : null}
          </div>
          {seller.contactTextPhone || seller.contactPhone || seller.contactEmail ? (
            <p className="mt-2 text-[10.5px] leading-relaxed text-muted-foreground">
              Enabled contact options go directly to the seller. Use Bluebird messaging below if you
              prefer to keep the conversation in the marketplace.
            </p>
          ) : (
            <p className="mt-2 text-[10.5px] leading-relaxed text-muted-foreground">
              This seller has not enabled direct phone, text, or email contact for this listing.
            </p>
          )}
        </div>
      )}
      <AdminBusinessPerformanceLink sellerSlug={seller.slug} />
      <Link
        to="/sellers/$slug"
        params={{ slug: seller.slug }}
        className="mt-4 flex items-center justify-between border-t border-border/70 pt-4 text-[12.5px] font-semibold text-primary hover:underline"
      >
        {listing.vehicle
          ? "View seller profile"
          : listing.job
            ? "All Jobs from This Employer"
            : "More From This Seller"}{" "}
        <CaretRight size={15} />
      </Link>
    </section>
  );
}

function ProfileStrength({ seller }: { seller: NonNullable<ClassifiedDetail["seller"]> }) {
  return (
    <StrengthMeter
      unclaimed={!seller.userId || seller.managedByBluebird === true}
      checks={[
        Boolean(seller.avatarUrl),
        Boolean(seller.bio),
        seller.payoutVerified,
        seller.reviewCount > 0,
        Boolean(seller.memberSince && new Date().getFullYear() - seller.memberSince >= 1),
      ]}
    />
  );
}

/** Imported listing details cannot establish account tenure or a completed profile. */
function SinceAndStrength({
  seller,
  checks,
}: {
  seller?: ClassifiedDetail["seller"];
  checks: boolean[];
}) {
  if (!seller?.userId || seller.managedByBluebird)
    return <StrengthMeter checks={checks} unclaimed />;
  const year = seller.memberSince;
  return (
    <>
      {year ? (
        <p className="mt-4 text-[12px]">
          <span className="font-semibold">On Bluebird since:</span> {year}
        </p>
      ) : null}
      <ProfileStrength seller={seller} />
    </>
  );
}

function StrengthMeter({ checks, unclaimed = false }: { checks: boolean[]; unclaimed?: boolean }) {
  const completed = Math.min(5, checks.filter(Boolean).length);
  const score = unclaimed ? completed / 2 : completed;
  const percentage = Math.round((score / 5) * 100);
  const label = unclaimed
    ? `Unclaimed · ${percentage}%`
    : completed >= 4
      ? "Strong"
      : completed >= 2
        ? "Good"
        : "New";
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between text-[12px]">
        <span className="font-semibold">Profile strength</span>
        <span className="font-semibold text-primary">{label}</span>
      </div>
      <div
        className="mt-1.5 grid grid-cols-5 gap-1"
        role="progressbar"
        aria-label={unclaimed ? "Unclaimed profile completion" : "Profile completion"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percentage}
        aria-valuetext={
          unclaimed
            ? `${percentage}% complete; claiming is required to complete the profile`
            : label
        }
      >
        {Array.from({ length: 5 }, (_, index) => (
          <span key={index} className="h-1.5 overflow-hidden rounded-full bg-secondary">
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${Math.max(0, Math.min(1, score - index)) * 100}%` }}
            />
          </span>
        ))}
      </div>
    </div>
  );
}

function VehicleHistoryCard({ vehicle }: { vehicle: ClassifiedDetail["vehicle"] }) {
  const { vehicleHistoryPurchases = true } = useListingDetailRuntime();
  if (!vehicle || !vehicleHistoryPurchases) return null;
  return (
    <section className="soft-card px-5 py-5">
      <div className="flex items-center gap-3 border-b border-border pb-4">
        <span className="grid h-9 w-8 shrink-0 place-items-end overflow-hidden rounded-lg bg-brand-warm shadow-sm">
          <img
            src="https://images.carfax.com/image/1000257/Car-Fox_Looking-Left-cropped-med.png?width=416"
            alt="CARFAX Car Fox"
            className="h-[40px] w-auto max-w-none translate-y-0.5 object-contain"
          />
        </span>
        <div>
          <p className="text-[23px] font-black leading-none tracking-[-0.04em] text-foreground">
            CARFAX
          </p>
          <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-brand-warm">
            Vehicle history
          </p>
        </div>
      </div>
      <div className="mt-5 flex items-center gap-2">
        <FileText size={18} weight="duotone" className="text-primary" />
        <h2 className="text-[14px] font-bold">Vehicle history report</h2>
      </div>
      <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
        Review title, accident, and ownership history before you buy. A CARFAX report may require a
        separate purchase.
      </p>
      <a
        href="https://www.carfax.com/vehicle-history-reports/"
        target="_blank"
        rel="noreferrer"
        className="mt-4 inline-flex items-center gap-1 text-[12.5px] font-semibold text-primary hover:underline"
      >
        Get a CARFAX report <CaretRight size={15} />
      </a>
    </section>
  );
}

function MarketCheckContactCard({ listing }: { listing: ClassifiedDetail }) {
  const { onContact: trackSellerContact } = useListingDetailRuntime();
  const source = listing.externalVehicle;
  if (!source) return null;
  const dealer = source.dealer;
  const name =
    source.sourceKind === "fsbo"
      ? "Private seller"
      : (dealer?.name ?? source.location.sellerName ?? "Vehicle seller");
  const phone = dealer?.phone;
  const email = listing.id.startsWith("dealerfeed-") ? listing.seller?.contactEmail : null;
  return (
    <section className="soft-card p-5 sm:p-6">
      <ListingSellerIdentity
        name={name}
        imageUrl={listing.dealer?.logoUrl}
        title={
          listing.dealer?.slug ? (
            <IdentityPeek
              name={name}
              image={listing.dealer.logoUrl}
              location={[listing.dealer.city, listing.dealer.state].filter(Boolean).join(", ")}
              action={
                <Link to="/dealers/$slug" params={{ slug: listing.dealer.slug }}>
                  View dealership and inventory
                </Link>
              }
            />
          ) : (
            name
          )
        }
        subtitle={[dealer?.city ?? source.location.city, dealer?.state ?? source.location.state]
          .filter(Boolean)
          .join(", ")}
        badge={hasApprovedDealer(listing) ? <VerifiedDealerBadge /> : null}
      />
      {dealer?.street || dealer?.zip ? (
        <p className="mt-4 flex items-start gap-1.5 text-[12px] leading-relaxed text-primary">
          <MapPin size={14} weight="fill" className="mt-0.5 shrink-0" />
          {[dealer.street, dealer.city, dealer.state, dealer.zip].filter(Boolean).join(", ")}
        </p>
      ) : null}
      {listing.id.startsWith("dealerfeed-") && listing.dealer?.slug ? (
        <Link
          to="/dealers/$slug"
          params={{ slug: listing.dealer.slug }}
          className="mt-3 block text-sm font-semibold text-primary hover:underline"
        >
          View dealership and inventory
        </Link>
      ) : null}
      <SinceAndStrength
        seller={listing.seller}
        checks={[
          Boolean(listing.dealer?.logoUrl),
          hasApprovedDealer(listing),
          Boolean(phone),
          Boolean(dealer?.street),
          Boolean(listing.dealer?.slug),
        ]}
      />
      <div className="mt-4 grid grid-cols-2 gap-2" aria-label="Dealership contact methods">
        {phone ? (
          <a
            href={`tel:${phone.replace(/[^\d+]/g, "")}`}
            onClick={() => trackSellerContact("call", listing)}
            className="col-start-1 row-start-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border text-[12px] font-medium hover:border-primary hover:bg-primary/5 hover:text-primary"
          >
            <Phone size={15} aria-hidden="true" /> Call
          </a>
        ) : null}
        {hasApprovedDealer(listing) && listing.seller?.userId ? (
          <button
            type="button"
            disabled={listing.seller.allowInternalMessages === false}
            onClick={() => window.dispatchEvent(new Event(OPEN_LISTING_MESSAGE_EVENT))}
            className="col-start-2 row-start-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary px-2 text-[12px] font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
            aria-label="Message dealership"
          >
            <ChatCircle size={15} aria-hidden="true" /> Message
          </button>
        ) : null}
        {dealer?.website ? (
          <a
            href={dealer.website}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="col-start-1 row-start-2 inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border text-[12px] font-medium hover:border-primary hover:bg-primary/5 hover:text-primary"
          >
            <Globe size={15} aria-hidden="true" /> Website
          </a>
        ) : null}
        {email ? (
          <a
            href={`mailto:${email}?subject=${encodeURIComponent(listing.title)}`}
            onClick={() => trackSellerContact("email", listing)}
            className="col-start-2 row-start-2 inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border text-[12px] font-medium hover:border-primary hover:bg-primary/5 hover:text-primary"
          >
            <EnvelopeSimple size={15} aria-hidden="true" /> Email
          </a>
        ) : null}
      </div>
      <AdminBusinessPerformanceLink businessKey={businessForListing(listing)?.key} />
    </section>
  );
}

function MarketCheckDetailSections({ listing }: { listing: ClassifiedDetail }) {
  const source = listing.externalVehicle;
  if (!source) return null;
  const build = source.build;
  const rows: [string, string | null][] = [
    ["Version", build.version],
    ["Vehicle type", build.vehicleType],
    ["Engine", build.engine],
    ["Engine size", build.engineSize != null ? `${build.engineSize} L` : null],
    ["Engine block", build.engineBlock],
    ["Cylinders", build.cylinders != null ? String(build.cylinders) : null],
    ["Doors", build.doors != null ? String(build.doors) : null],
    ["Seating", build.seating],
    ["Powertrain", build.powertrainType],
    ["City MPG", build.cityMpg != null ? String(build.cityMpg) : null],
    ["Highway MPG", build.highwayMpg != null ? String(build.highwayMpg) : null],
    [
      "Interior color",
      String(source.raw.interior_color ?? source.raw.base_int_color ?? "") || null,
    ],
    ["Manufactured in", build.madeIn],
    ["Stock number", source.stockNumber],
    ["Seller type", source.sellerType],
    ["Inventory type", source.inventoryType],
    ["Certified", source.certified ? "Yes" : null],
    ["Vehicle status", source.vehicleStatus ?? source.availabilityStatus],
    ["In transit", source.inTransit === true ? "Yes" : source.inTransit === false ? "No" : null],
    ["Days on market", source.dom != null ? String(source.dom) : null],
    ["Active days", source.domActive != null ? String(source.domActive) : null],
    ["Days on site", source.dosActive != null ? String(source.dosActive) : null],
    ["MSRP", source.msrp != null ? wholeDollars(source.msrp) : null],
    ["Fees", source.fees != null ? wholeDollars(source.fees) : null],
    [
      "Price includes fees",
      source.priceIncludesFees == null ? null : source.priceIncludesFees ? "Yes" : "No",
    ],
    ["Previous price", source.referencePrice != null ? wholeDollars(source.referencePrice) : null],
    ["Price change", source.priceChangePercent != null ? `${source.priceChangePercent}%` : null],
  ].filter(([, value]) => Boolean(value)) as [string, string][];
  const groups = [
    ["Vehicle details", rows.slice(0, 13)],
    ["Listing details", rows.slice(13)],
  ] as const;
  const list = (title: string, values: string[]) =>
    values.length ? (
      <section className="mt-7 border-t border-border/70 pt-6">
        <h3 className="text-[15px] font-bold">{title}</h3>
        <ul className="mt-3 flex flex-wrap gap-2">
          {values.map((value) => (
            <li
              key={value}
              className="rounded-full border border-border/70 bg-secondary/40 px-3 py-1.5 text-[12.5px]"
            >
              {value}
            </li>
          ))}
        </ul>
      </section>
    ) : null;
  return (
    <div className="mt-7">
      {groups.map(([title, groupRows]) => (
        <section
          key={title}
          className="mt-7 border-t border-border/70 pt-6 first:mt-0 first:border-t-0 first:pt-0"
        >
          <h3 className="text-[15px] font-bold">{title}</h3>
          <SpecGrid
            rows={groupRows
              .filter((row) => Boolean(row[1]))
              .map(([label, value]) => [label, value!] as [string, string])}
          />
        </section>
      ))}
      {list("Options", source.extra.options)}
      {list("Features", source.extra.features)}
      {list("High-value features", source.extra.highValueFeatures)}
      {list("Option packages", source.extra.optionsPackages)}
      {source.finance || source.lease ? (
        <section className="mt-7 border-t border-border/70 pt-6">
          <h3 className="text-[15px] font-bold">Finance and lease offers</h3>
          <SpecGrid
            rows={
              [
                [
                  "Finance term",
                  source.finance?.loanTerm != null ? `${source.finance.loanTerm} months` : null,
                ],
                [
                  "Finance APR",
                  source.finance?.loanApr != null ? `${source.finance.loanApr}%` : null,
                ],
                [
                  "Finance down payment",
                  source.finance?.downPayment != null
                    ? wholeDollars(source.finance.downPayment)
                    : null,
                ],
                [
                  "Estimated finance payment",
                  source.finance?.estimatedMonthlyPayment != null
                    ? `${wholeDollars(source.finance.estimatedMonthlyPayment)}/mo`
                    : null,
                ],
                ["Lease term", source.lease?.term != null ? `${source.lease.term} months` : null],
                [
                  "Lease down payment",
                  source.lease?.downPayment != null ? wholeDollars(source.lease.downPayment) : null,
                ],
                [
                  "Estimated lease payment",
                  source.lease?.estimatedMonthlyPayment != null
                    ? `${wholeDollars(source.lease.estimatedMonthlyPayment)}/mo`
                    : null,
                ],
              ].filter(([, value]) => Boolean(value)) as [string, string][]
            }
          />
        </section>
      ) : null}
      {source.priceHistory.length ? (
        <section className="mt-7 border-t border-border/70 pt-6">
          <h3 className="text-[15px] font-bold">Price history</h3>
          <div className="mt-3 divide-y divide-border/70 text-[13px]">
            {source.priceHistory.map((item, index) => (
              <div
                key={`${item.label}-${index}`}
                className="flex items-center justify-between gap-4 py-2.5"
              >
                <span>{item.label}</span>
                <span className="numeric font-semibold">
                  {item.amount != null ? wholeDollars(item.amount) : "—"}
                  {item.date ? ` · ${new Date(item.date).toLocaleDateString()}` : ""}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function MarketCheckSourceCredit({ listing }: { listing: ClassifiedDetail }) {
  const source = listing.externalVehicle;
  if (!source) return null;
  return (
    <p className="border-t border-border/70 pt-4 text-[11px] text-muted-foreground">
      {listing.id.startsWith("dealerfeed-")
        ? `Inventory provided with permission by ${source.dealer?.name ?? "the dealership"}.`
        : "Vehicle listing data provided by MarketCheck."}
      {source.sourceUrl ? (
        <a
          href={source.sourceUrl}
          data-business-action="vehicle_source"
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="ml-1 font-semibold text-primary hover:underline"
        >
          View original listing <ArrowSquareOut size={13} className="inline" aria-hidden="true" />
        </a>
      ) : null}
    </p>
  );
}

/** Views and saves beside the header buttons, like KSL's "44 👁 2 ♡". */
function ListingStatsInline({ listing }: { listing: ClassifiedDetail }) {
  const { stats } = useListingDetailRuntime();
  if (!stats) return null;
  return (
    <div className="mr-1 flex items-center gap-3 text-[12.5px] font-medium text-muted-foreground">
      <span
        className="inline-flex items-center gap-1"
        title={`${stats.views} page view${stats.views === 1 ? "" : "s"}`}
      >
        <span className="numeric">{stats.views}</span> <Eye size={16} aria-hidden="true" />
        <span className="sr-only">views</span>
      </span>
      <span
        className="inline-flex items-center gap-1"
        title={`Saved by ${stats.favorites} member${stats.favorites === 1 ? "" : "s"}`}
      >
        <span className="numeric">{stats.favorites}</span> <Heart size={16} aria-hidden="true" />
        <span className="sr-only">saves</span>
      </span>
    </div>
  );
}

function PageStatsCard({ listing }: { listing: ClassifiedDetail }) {
  const { stats } = useListingDetailRuntime();
  const formatDate = (value: string) =>
    new Date(value).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  const daysBetween = (from: string, to: number) =>
    Math.max(0, Math.round((to - new Date(from).getTime()) / (1000 * 60 * 60 * 24)));
  const now = Date.now();
  const hasPostedDate = Number.isFinite(Date.parse(listing.createdAt));
  const daysOnline = daysBetween(listing.createdAt, now);
  const daysLeft = listing.expiresAt
    ? daysBetween(listing.createdAt, new Date(listing.expiresAt).getTime()) - daysOnline
    : null;
  return (
    <section className="soft-card px-5 py-5">
      <h2 className="text-[14px] font-bold">Page stats</h2>
      <dl className="mt-3 divide-y divide-border/70 text-[12px]">
        <div className="flex items-center justify-between gap-4 py-2 first:pt-0">
          <dt className="text-muted-foreground">Listing number</dt>
          <dd className="numeric flex items-center justify-end gap-1 font-medium">
            {listing.listingNumber ?? listing.id}
            <CopyButton value={listing.listingNumber ?? listing.id} label="Copy listing number" />
          </dd>
        </div>
        {hasPostedDate && (
          <div className="flex items-center justify-between gap-4 py-2">
            <dt className="text-muted-foreground">
              {listing.externalMerchandise ? "Added to Bluebird" : "Posted"}
            </dt>
            <dd className="text-right font-medium">{formatDate(listing.createdAt)}</dd>
          </div>
        )}
        {listing.expiresAt && (
          <div className="flex items-center justify-between gap-4 py-2">
            <dt className="text-muted-foreground">Expires</dt>
            <dd className="text-right font-medium">{formatDate(listing.expiresAt)}</dd>
          </div>
        )}
        {hasPostedDate && (
          <div className="flex items-center justify-between gap-4 py-2">
            <dt className="text-muted-foreground">Days online</dt>
            <dd className="numeric text-right font-medium">{daysOnline}</dd>
          </div>
        )}
        {hasPostedDate && daysLeft != null && (
          <div className="flex items-center justify-between gap-4 py-2">
            <dt className="text-muted-foreground">Days left</dt>
            <dd className="numeric text-right font-medium">{Math.max(0, daysLeft)}</dd>
          </div>
        )}
        <div className="flex items-center justify-between gap-4 py-2">
          <dt className="text-muted-foreground">Page views</dt>
          <dd className="numeric text-right font-medium">{stats ? stats.views : "—"}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2">
          <dt className="text-muted-foreground">Favorited</dt>
          <dd className="numeric text-right font-medium">{stats ? stats.favorites : "—"}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2 last:pb-0">
          <dt className="text-muted-foreground">Status</dt>
          {listing.ended ? (
            <dd className="text-right font-medium text-muted-foreground">
              {listing.ended.reason === "sold" ? "Sold" : "Expired"}
            </dd>
          ) : (
            <dd className="inline-flex items-center gap-1.5 text-right font-medium text-primary">
              {listing.externalMerchandise ? null : <CheckCircle size={13} weight="fill" />} Active
            </dd>
          )}
        </div>
      </dl>
    </section>
  );
}

function TrustSafetyCard({ listing }: { listing: ClassifiedDetail }) {
  const isVehicle = Boolean(listing.vehicle);
  return (
    <section className="rounded-[24px] border border-[#153e52] bg-[#113345] px-5 py-6 text-white shadow-[0_12px_30px_-20px_rgba(17,51,69,0.6)] [&_button]:border-white/40 [&_button]:text-white [&_button:hover]:bg-white/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[14px] font-bold">Safe. Simple. Trusted.</h2>
        <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-1 text-[10px] font-semibold text-white">
          <ShieldCheck size={13} weight="fill" /> Bluebird Marketplace Safety
        </span>
      </div>
      <p className="mt-2 text-[12px] leading-relaxed text-white/75">
        Bluebird Marketplace reviews listings for marketplace policy. Always inspect the item,
        confirm the details, and agree on the final price before exchanging money.
      </p>
      <FlagListingDialog listingId={listing.id} isMock={listing.isMock === true} />
      {listing.seller?.payoutVerified && (
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-white/75">
          <CheckCircle size={13} weight="fill" className="text-primary" /> Payout identity verified
          through Bluebird’s payment provider. This does not verify the listing, item condition,
          ownership, or transaction.
        </p>
      )}
      {isVehicle && (
        <p className="mt-3 text-[11px] leading-relaxed text-white/75">
          {isPowersportsCategory(listing.categorySlug)
            ? "Verify operating hours or mileage, condition, and ownership paperwork."
            : "Vehicle buyers should also verify title, mileage, condition, and ownership paperwork."}
        </p>
      )}
    </section>
  );
}

export function EndedListingBanner({ listing }: { listing: ClassifiedDetail }) {
  const sold = listing.ended?.reason === "sold";
  return (
    <div className="mx-auto max-w-[1360px] px-4 pt-6 sm:px-7 lg:px-10">
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-secondary px-5 py-4"
      >
        <div>
          <p className="text-[15px] font-bold">
            {sold ? "This listing has sold" : "This listing has expired"}
          </p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            It's no longer available, but there are similar {similarNoun(listing)} nearby.
          </p>
        </div>
        <a
          href={nearbyPagePath(listing.categorySlug, listing.city)}
          className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-[13px] font-semibold text-primary-foreground"
        >
          See similar {similarNoun(listing)}
        </a>
      </div>
    </div>
  );
}

export function similarNoun(listing: ClassifiedDetail) {
  if (listing.vehicle) return "vehicles";
  if (listing.job) return "jobs";
  if (listing.home) return "homes";
  if (listing.service) return "services";
  return "items";
}

function ListingDetailContent({
  listing,
  handleShare,
}: {
  listing: ClassifiedDetail;
  handleShare: () => Promise<void>;
}) {
  const { onPrint } = useListingDetailRuntime();
  const [activeTab, setActiveTab] = useState<"description" | "specifications" | "location">(
    "description",
  );
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);

  const vehicle = listing.vehicle;
  const marketCheck = listing.externalVehicle;
  const rv = listing.categorySlug === "rvs-campers";
  const towableRv =
    rv && listing.itemDetails?.itemType && !rvHasOdometer(listing.itemDetails.itemType);
  const isVehicle = Boolean(vehicle);
  const powersports = isPowersportsCategory(listing.categorySlug);
  const engineSize = listing.itemDetails?.engineCc ? `${listing.itemDetails.engineCc} cc` : null;
  const engineHours = listing.itemDetails?.engineHours
    ? `${listing.itemDetails.engineHours} hr`
    : null;
  // Cars and trucks link to their make and model page.
  const pageMake = listing.categorySlug === "cars-trucks" ? canonicalMake(vehicle?.make) : null;
  const pageModel = pageMake ? canonicalModel(pageMake, vehicle?.model) : null;
  // "Not applicable" (animals, homes, jobs, services) isn't worth a line.
  const condition =
    listing.condition === "not_applicable"
      ? ""
      : (conditionLabels[listing.condition] ?? listing.condition);
  const specRows: [string, string][] = vehicle
    ? ([
        [
          rv ? "RV type" : listing.itemDetails?.itemType ? "Vehicle type" : "Body style",
          listing.itemDetails?.itemType || vehicle.bodyStyle,
        ],
        ["Subtype", listing.itemDetails?.powersportsSubtype],
        [rv ? "Floorplan" : "Trim", vehicle.trim],
        ...(rv ? rvSpecRows(listing.itemDetails) : []),
        ["Engine displacement", engineSize],
        ["Engine hours", engineHours],
        ["Seats", listing.itemDetails?.seats],
        ["Transmission", vehicle.transmission],
        ["Drivetrain", vehicle.drivetrain],
        ["Fuel", vehicle.fuelType],
        ["Exterior", vehicle.exteriorColor],
        ["Title", vehicle.titleStatus],
        ["VIN", vehicle.vin],
        ...(marketCheck
          ? ([
              ["Seller type", marketCheck.sellerType],
              ["Inventory", marketCheck.inventoryType],
              ["Certified", marketCheck.certified ? "Yes" : null],
              ["Status", marketCheck.vehicleStatus ?? marketCheck.availabilityStatus],
            ] as [string, string | null][])
          : []),
        ["Condition", condition],
        ["Fulfillment", formatFulfillmentLabel(listing.fulfillmentMode, true)],
      ].filter(([, value]) => Boolean(value)) as [string, string][])
    : ([
        ["Condition", condition],
        ["Fulfillment", formatFulfillmentLabel(listing.fulfillmentMode)],
      ].filter(([, value]) => Boolean(value)) as [string, string][]);

  const title = listingDetailTitle(listing);
  const description = listing.description?.trim() ?? "";
  const exactDealerAddress =
    vehicle && hasApprovedDealer(listing) && listing.dealer?.address
      ? [
          listing.dealer.address,
          listing.dealer.city || listing.city,
          listing.dealer.state || listing.state,
          listing.dealer.postalCode || listing.postalCode,
        ]
          .filter(Boolean)
          .join(", ")
      : null;
  const locationQuery = encodeURIComponent(
    exactDealerAddress ?? `${listing.city}, ${listing.state}`,
  );

  if (!isVehicle) {
    if (listing.categorySlug === "other-real-estate") {
      return (
        <HomeListingDetail
          listing={listing}
          title={title}
          description={description}
          handleShare={handleShare}
        />
      );
    }
    if (listing.categorySlug === "jobs") {
      return (
        <JobListingDetail
          listing={listing}
          title={title}
          locationQuery={locationQuery}
          handleShare={handleShare}
        />
      );
    }
    if (listing.categorySlug === "services") {
      return (
        <ServiceListingDetail
          listing={listing}
          title={title}
          locationQuery={locationQuery}
          handleShare={handleShare}
        />
      );
    }
    return (
      <GeneralListingDetail
        listing={listing}
        title={title}
        condition={condition}
        itemDetails={listing.itemDetails ?? {}}
        description={description}
        locationQuery={locationQuery}
        handleShare={handleShare}
      />
    );
  }

  return (
    <DetailPage className="mx-auto max-w-[1360px] px-4 pb-6 pt-3 sm:px-7 sm:pb-8 sm:pt-4 lg:px-10">
      <nav
        aria-label="Breadcrumb"
        className="overflow-x-auto pb-1 text-[12px] text-muted-foreground sm:text-[13px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <ol className="flex min-w-max items-center gap-2 sm:gap-2.5">
          <li>
            <Link
              to="/"
              aria-label="Home"
              className="flex items-center rounded-sm text-muted-foreground transition hover:text-primary"
            >
              <House size={17} aria-hidden="true" />
            </Link>
          </li>
          <li className="flex items-center gap-2 sm:gap-2.5">
            <CaretRight size={13} aria-hidden="true" />
            <Link to="/browse" search={{}} className="transition hover:text-primary">
              Search
            </Link>
          </li>
          {listing.categorySlug ? (
            <li className="flex items-center gap-2 sm:gap-2.5">
              <CaretRight size={13} aria-hidden="true" />
              <Link
                to="/browse"
                search={{ category: listing.categorySlug, vehicleMode: "results" }}
                className="transition hover:text-primary"
              >
                {listing.categoryName}
              </Link>
            </li>
          ) : null}
          {listing.itemDetails?.itemType && listing.categorySlug ? (
            <li className="flex items-center gap-2 sm:gap-2.5">
              <CaretRight size={13} aria-hidden="true" />
              <Link
                to="/browse"
                search={{
                  ...classifiedSubcategorySearch(
                    listing.categorySlug,
                    listing.itemDetails.itemType,
                  ),
                  vehicleMode: "results",
                }}
                className="transition hover:text-primary"
              >
                {listing.itemDetails.itemType}
              </Link>
            </li>
          ) : null}
          {pageMake ? (
            <li className="flex items-center gap-2 sm:gap-2.5">
              <CaretRight size={13} aria-hidden="true" />
              <a href={vehiclePagePath(pageMake)} className="transition hover:text-primary">
                {pageMake}
              </a>
            </li>
          ) : null}
          {pageMake && pageModel ? (
            <li className="flex items-center gap-2 sm:gap-2.5">
              <CaretRight size={13} aria-hidden="true" />
              <a
                href={vehiclePagePath(pageMake, pageModel)}
                className="transition hover:text-primary"
              >
                {pageModel}
              </a>
            </li>
          ) : null}
          {listing.city ? (
            <li className="flex items-center gap-2 sm:gap-2.5">
              <CaretRight size={13} aria-hidden="true" />
              <Link
                to="/browse"
                search={{
                  category: listing.categorySlug ?? undefined,
                  vehicleMode: "results",
                  make: pageMake ?? undefined,
                  model: pageModel ?? undefined,
                  city: listing.city,
                  state: listing.state,
                }}
                className="transition hover:text-primary"
              >
                {placeLabel(listing.city, listing.state)}
              </Link>
            </li>
          ) : null}
          <li className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <CaretRight size={13} aria-hidden="true" />
            <span aria-current="page" className="max-w-[min(50vw,360px)] truncate text-foreground">
              {title}
            </span>
          </li>
        </ol>
      </nav>

      <div className="mt-3 sm:mt-4">
        <header aria-label="Vehicle listing summary" className="space-y-2.5">
          <div className="space-y-2">
            <div>
              <h1 className="text-[25px] font-bold leading-[1.2] tracking-tight sm:text-[30px]">
                {title}
              </h1>
              {vehicle &&
                !listing.externalVehicle &&
                !listing.title.toLowerCase().includes(title.toLowerCase()) &&
                !title.toLowerCase().includes(listing.title.toLowerCase()) && (
                  <p className="mt-1 text-[14px] text-muted-foreground">{listing.title}</p>
                )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-muted-foreground">
              <span className="flex items-center gap-1.5 text-primary">
                <MapPin size={15} weight="fill" /> {placeLabel(listing.city, listing.state)}
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="mr-1 text-border">
                  ·
                </span>{" "}
                {postedAge(listing.createdAt)}
              </span>
              {!towableRv && vehicle?.mileage != null && (
                <span className="flex items-center gap-1.5">
                  <Gauge size={15} /> {formatMileage(vehicle.mileage)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <ListingStatsInline listing={listing} />
              {listing.externalHome ? (
                <PartnerHomeHeartButton
                  listingId={listing.id}
                  title={title}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              ) : listing.externalVehicle ? (
                <PartnerVehicleHeartButton
                  listingId={listing.id}
                  title={title}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              ) : (
                <WatchHeartButton
                  productId={listing.productId}
                  productSlug={listing.productSlug}
                  productName={title}
                  isDemo={listing.isMock === true}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              )}
              <button
                type="button"
                aria-label="Share listing"
                onClick={() => void handleShare()}
                className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground"
              >
                <ShareNetwork size={18} />
              </button>
              <DetailQuickActions listing={listing} />
              {onPrint && (
                <button
                  type="button"
                  aria-label="Print listing"
                  onClick={onPrint}
                  disabled={!onPrint}
                  className="hidden h-9 w-9 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground sm:grid"
                >
                  <Printer size={18} />
                </button>
              )}
            </div>
          </div>
          <div
            aria-label={
              listing.itemDetails?.listingMode === "rent" ? "Rental rate" : "Asking price"
            }
            className="pt-1 lg:hidden"
          >
            <VehiclePrice listing={listing} compact inlineComparison />
          </div>
        </header>
      </div>
      <div className="native-detail-grid mt-4 grid items-start gap-7 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,370px)]">
        <div className="native-detail-body min-w-0 space-y-7">
          <div className="min-w-0">
            <Gallery listing={listing} />
          </div>
          <div className="min-w-0 space-y-7">
            <section
              className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"
              aria-label="Key vehicle facts"
            >
              {vehicle?.year != null && (
                <QuickFact
                  label="Year"
                  value={String(vehicle.year)}
                  icon={<span className="text-primary">#</span>}
                />
              )}
              {!towableRv && vehicle?.mileage != null && (
                <QuickFact
                  label="Mileage"
                  value={formatMileage(vehicle.mileage) ?? "Not listed"}
                  icon={<Gauge size={16} className="text-primary" />}
                />
              )}
              {engineSize && (
                <QuickFact
                  label="Engine displacement"
                  value={engineSize}
                  icon={<Wrench size={16} className="text-primary" />}
                />
              )}
              {engineHours && (
                <QuickFact
                  label="Engine hours"
                  value={engineHours}
                  icon={<Clock size={16} className="text-primary" />}
                />
              )}
              {vehicle?.transmission && (
                <QuickFact
                  label="Transmission"
                  value={vehicle.transmission}
                  icon={<GearSix size={16} className="text-primary" />}
                />
              )}
              {condition && (
                <QuickFact
                  label="Condition"
                  value={condition}
                  icon={<ShieldCheck size={16} className="text-primary" />}
                />
              )}
            </section>

            <section className="soft-card overflow-hidden">
              <div className={listingTabListClass} role="tablist" aria-label="Listing information">
                {(["description", "specifications", "location"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab}
                    onClick={() => setActiveTab(tab)}
                    className={listingTabClass(activeTab === tab)}
                  >
                    {tab === "location" ? "Location" : tab}
                  </button>
                ))}
              </div>
              <div className="p-5 sm:p-7">
                {activeTab === "description" && (
                  <div>
                    <div
                      className={`relative overflow-hidden ${!descriptionExpanded && description.length > 720 ? "max-h-[300px]" : ""}`}
                    >
                      <h2 className="text-[18px] font-bold">Description</h2>
                      {description ? (
                        <p className="mt-3 whitespace-pre-line text-[14px] leading-7 text-muted-foreground">
                          {description}
                        </p>
                      ) : (
                        <p className="mt-3 text-[14px] text-muted-foreground">
                          {listing.externalVehicle
                            ? "No description was included with this listing."
                            : "The seller has not added a description yet."}
                        </p>
                      )}
                      {!descriptionExpanded && description.length > 720 && (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-card to-transparent" />
                      )}
                    </div>
                    {description.length > 720 && (
                      <button
                        type="button"
                        onClick={() => setDescriptionExpanded((expanded) => !expanded)}
                        className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-primary hover:underline"
                      >
                        {descriptionExpanded ? "Show less" : "See more"}{" "}
                        <CaretDown size={15} className={descriptionExpanded ? "rotate-180" : ""} />
                      </button>
                    )}
                  </div>
                )}
                {activeTab === "specifications" && (
                  <div>
                    <h2 className="text-[18px] font-bold">Specifications</h2>
                    <div className="mt-4">
                      <SpecGrid rows={specRows} />
                    </div>
                    <MarketCheckDetailSections listing={listing} />
                  </div>
                )}
                {activeTab === "location" && (
                  <div>
                    <h2 className="text-[18px] font-bold">Listing location</h2>
                    <div className="mt-4 overflow-hidden rounded-2xl border border-border/70 bg-secondary/45">
                      <ListingMapEmbed locationQuery={locationQuery} title="Listing location map" />
                      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                          <MapTrifold
                            size={24}
                            weight="duotone"
                            className="mt-0.5 shrink-0 text-primary"
                          />
                          <div>
                            <p className="font-semibold">
                              {exactDealerAddress ?? placeLabel(listing.city, listing.state)}
                            </p>
                            <p className="mt-1 text-[12px] text-muted-foreground">
                              {exactDealerAddress
                                ? "Dealership location. Get directions and visit during business hours."
                                : "Approximate public location. Confirm the exact meeting location before pickup."}
                            </p>
                          </div>
                        </div>
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${locationQuery}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-primary px-4 text-[12px] font-semibold text-primary-foreground hover:opacity-90"
                        >
                          Open map
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {listing.sellerNote && (
              <section className="rounded-2xl border border-primary/20 bg-primary/5 px-5 py-4">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-primary">
                  Note from the seller
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed">{listing.sellerNote}</p>
              </section>
            )}
          </div>
          <section aria-label="Vehicle resources" className="grid gap-5 sm:grid-cols-2">
            <section className="soft-card px-5 py-5">
              <h2 className="text-[14px] font-bold">Before you meet</h2>
              <ul className="mt-3 space-y-3 text-[12px] leading-relaxed text-muted-foreground">
                <li className="flex items-start gap-2">
                  <ShieldCheck size={16} className="mt-0.5 shrink-0 text-primary" /> Meet in a
                  public place and verify the vehicle and paperwork before paying.
                </li>
                <li className="flex items-start gap-2">
                  <Gauge size={16} className="mt-0.5 shrink-0 text-primary" />
                  {powersports
                    ? "Confirm operating hours or mileage, condition, ownership, and any fees with the seller."
                    : "Confirm mileage, title status, condition, and any fees with the seller."}
                </li>
                <li className="flex items-start gap-2">
                  <Flag size={16} className="mt-0.5 shrink-0 text-primary" /> Report anything
                  misleading or unsafe through Bluebird.
                </li>
              </ul>
            </section>
            <PageStatsCard listing={listing} />
          </section>
          {!hasApprovedDealer(listing) ? <MarketCheckSourceCredit listing={listing} /> : null}
        </div>

        <aside className="min-w-0 space-y-5">
          {!listing.ended ? (
            <section
              aria-label="Vehicle price"
              className="floating-card border-foreground/20 px-5 py-5"
            >
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {listing.itemDetails?.listingMode === "rent" ? "For rent" : "Seller price"}
              </p>
              <div className="mt-3">
                <VehiclePrice listing={listing} />
              </div>
            </section>
          ) : null}
          {listing.externalVehicle ? (
            <MarketCheckContactCard listing={listing} />
          ) : (
            <SellerCard listing={listing} />
          )}
          <ListingActions listing={listing} showPriceHeader={false} />

          {listing.priceCents > 0 ? (
            <VehiclePriceInsight key={listing.id} listingId={listing.id} />
          ) : null}

          {!towableRv &&
            !powersports &&
            listing.categorySlug !== "boats" &&
            listing.itemDetails?.itemType !== "Motorcycle trailer" && (
              <VehicleHistoryCard vehicle={vehicle} />
            )}

          <TrustSafetyCard listing={listing} />
        </aside>
      </div>
    </DetailPage>
  );
}

function homeRentalDetails(listing: ClassifiedDetail, description: string) {
  const home = listing.home;
  const source = `${listing.title} ${description}`;
  const bedrooms = source.match(/\b(\d+(?:\.\d+)?)\s*[- ]?(?:bed|bedroom)s?\b/i)?.[1];
  const bathrooms = source.match(/\b(\d+(?:\.\d+)?)\s*[- ]?(?:bath|bathroom)s?\b/i)?.[1];
  const squareFeet = source.match(/\b([\d,]+)\s*(?:sq\.?\s*ft|square feet)\b/i)?.[1];
  const availability =
    home?.available ??
    (/available\s+(?:now|immediately)/i.test(source) ? "Available now" : "Confirm availability");
  const pets =
    home?.pets ??
    (/no pets|pets?\s+not allowed/i.test(source)
      ? "Not allowed"
      : /pets?\s+(?:allowed|welcome)|pet friendly/i.test(source)
        ? "Allowed"
        : "Ask seller");
  const smoking =
    home?.smoking ??
    (/no smoking|smoking\s+(?:not allowed|prohibited)/i.test(source)
      ? "Not allowed"
      : /smoking\s+allowed/i.test(source)
        ? "Allowed"
        : "Ask seller");
  const parsedLeaseLength = source.match(
    /\b(month-to-month|\d+\s*(?:\/|to|-|–)\s*\d+\s*-?\s*months?|\d+\s*-?\s*months?)\b/i,
  )?.[1];
  const utilitiesText = source.match(
    /(?:utilities included with rent|utilities included|utilities)\s*:\s*([^\n.]+)/i,
  )?.[1];
  const parsedUtilities = (() => {
    const value = utilitiesText?.trim();
    if (!value) return [];
    if (/tenant|resident\s+(?:is\s+)?responsible|pays?\s+all/i.test(value)) {
      return [{ label: "All utilities", paidBy: "Tenant" }];
    }
    if (/none|not included/i.test(value)) {
      return [{ label: "Utilities", paidBy: "Tenant" }];
    }
    return [{ label: "Utilities", paidBy: value }];
  })();
  const securityDeposit = source.match(/security deposit\s*:\s*([^\n.]+)/i)?.[1]?.trim();
  const petDeposit = source.match(/(\$[\d,]+)\s+(?:additional\s+)?security deposit per pet/i)?.[1];
  const monthlyPetFee = source.match(/(\$[\d,]+)\s+monthly pet (?:rent|fee)/i)?.[1];
  const isRental =
    home?.mode === "rent" ||
    (home?.mode !== "buy" &&
      home?.mode !== "build" &&
      (listing.priceCents < 1_000_000 || /rent|rental|lease|per month|\/\s*mo/i.test(source)));
  const missing = listing.externalHome ? "Not provided by listing source" : "Ask seller";

  return {
    bedrooms:
      home?.bedrooms != null
        ? `${home.bedrooms} ${home.bedrooms === 1 ? "bed" : "beds"}`
        : bedrooms
          ? `${bedrooms} ${Number(bedrooms) === 1 ? "bed" : "beds"}`
          : missing,
    bathrooms:
      home?.bathrooms != null
        ? `${home.bathrooms} ${home.bathrooms === 1 ? "bath" : "baths"}`
        : bathrooms
          ? `${bathrooms} ${Number(bathrooms) === 1 ? "bath" : "baths"}`
          : missing,
    squareFeet:
      home?.squareFeet != null
        ? `${home.squareFeet.toLocaleString()} sq ft`
        : squareFeet
          ? `${squareFeet} sq ft`
          : missing,
    availability:
      listing.externalHome && home?.mode === "rent"
        ? "For rent"
        : listing.externalHome
          ? "For sale"
          : availability,
    pets,
    smoking,
    leaseLength: home?.leaseLength ?? parsedLeaseLength ?? "Confirm with seller",
    securityDeposit: securityDeposit ?? "Confirm with seller",
    petDeposit: petDeposit ?? null,
    monthlyPetFee: monthlyPetFee ?? null,
    propertyType: home?.propertyType ?? missing,
    yearBuilt: home?.yearBuilt != null ? String(home.yearBuilt) : missing,
    sellerType: home?.sellerType ?? listing.seller?.sellerType ?? missing,
    utilities: home?.utilities ?? [],
    utilitiesText: utilitiesText ?? null,
    amenities: home?.amenities ?? [],
    openHouse: home?.openHouse ?? null,
    community: home?.community ?? null,
    schoolDistrict: home?.schoolDistrict ?? missing,
    acreage: home?.acreage ?? missing,
    heating: home?.heating ?? missing,
    cooling: home?.cooling ?? missing,
    garageParking: home?.garageParking ?? missing,
    yard: home?.yard ?? missing,
    appliancesIncluded: home?.appliancesIncluded ?? missing,
    basementType: home?.basementType ?? missing,
    floorCoverings: home?.floorCoverings ?? missing,
    exteriorMaterial: home?.exteriorMaterial ?? missing,
    specialFeatures: home?.specialFeatures ?? missing,
    hoaFees: home?.hoaFees ?? "N/A",
    priceHistory: home?.priceHistory ?? [],
    taxHistory: home?.taxHistory ?? [],
    zestimate: home?.zestimate ?? null,
    rentZestimate: home?.rentZestimate ?? null,
    isRental,
  };
}

function HomeSafetyPanel({
  isRental,
  listingId,
  isMock = false,
}: {
  isRental: boolean;
  listingId: string;
  isMock?: boolean;
}) {
  return (
    <section className="rounded-[24px] border border-[#153e52] bg-[#113345] px-5 py-6 text-white shadow-[0_12px_30px_-20px_rgba(17,51,69,0.6)] sm:px-6 [&_button]:border-white/40 [&_button]:text-white [&_button:hover]:bg-white/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[18px] font-bold">Safe. Simple. Trusted.</h2>
        <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-1 text-[10px] font-semibold text-white">
          <ShieldCheck size={13} weight="fill" /> Bluebird Marketplace Safety
        </span>
      </div>
      <p className="mt-2 text-[12px] leading-relaxed text-white/75">
        {isRental
          ? "Never send a deposit before touring the home and verifying the owner or property manager. Review the lease, fees, utilities, and application process before paying."
          : "Never send money before touring the home and verifying ownership. Review disclosures, fees, inspection details, and the offer terms before making a payment."}
      </p>
      <FlagListingDialog listingId={listingId} isMock={isMock} />
    </section>
  );
}

const HOME_PLACEHOLDER =
  /^(ask seller|confirm with seller|confirm availability|not provided by listing source|n\/a|none)$/i;

/** A home fact worth showing: real data, not a stand-in like "Ask seller". */
function knownHomeFact(value: string | null | undefined): value is string {
  return Boolean(value && value.trim() && !HOME_PLACEHOLDER.test(value.trim()));
}

/** Principal and interest at 20% down, 6.75%, 30-year fixed. */
function estimatedMonthlyPayment(priceCents: number) {
  const principal = (priceCents / 100) * 0.8;
  const rate = 0.0675 / 12;
  return principal <= 0 ? 0 : (principal * rate) / (1 - Math.pow(1 + rate, -360));
}

const wholeDollars = (dollars: number) =>
  formatClassifiedPrice(Math.round(dollars) * 100, { wholeDollars: true });

/**
 * Zillow-style photo collage: one large photo with up to four beside it and
 * a "See all photos" button. Phones keep the swipeable gallery.
 */
function HomePhotoCollage({ listing }: { listing: ClassifiedDetail }) {
  const { photoFirst } = useListingDetailRuntime();
  if (photoFirst) return null;
  const images = listing.images;
  if (images.length === 0) return <Gallery listing={listing} />;
  const rest = images.slice(1);
  const side = rest.length >= 4 ? rest.slice(0, 4) : rest.length >= 2 ? rest.slice(0, 2) : rest;
  const grid =
    side.length === 4
      ? "grid-cols-4 grid-rows-2"
      : side.length === 2
        ? "grid-cols-3 grid-rows-2"
        : side.length === 1
          ? "grid-cols-3 grid-rows-1"
          : "grid-cols-1";
  return (
    <>
      <div className="lg:hidden">
        <Gallery listing={listing} />
      </div>
      <Dialog>
        <div
          className={`relative hidden h-[460px] gap-2 overflow-hidden rounded-[28px] lg:grid ${grid}`}
        >
          <DialogTrigger asChild>
            <button
              type="button"
              aria-label="Show all photos"
              className={`group overflow-hidden bg-secondary ${side.length ? "col-span-2 row-span-2" : ""}`}
            >
              <img
                src={images[0]!.url}
                alt={images[0]!.alt}
                fetchPriority="high"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </button>
          </DialogTrigger>
          {side.map((image) => (
            <DialogTrigger asChild key={image.url}>
              <button
                type="button"
                aria-label="Show all photos"
                className="group overflow-hidden bg-secondary"
              >
                <img
                  src={image.url}
                  alt={image.alt}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </button>
            </DialogTrigger>
          ))}
          {images.length > 1 ? (
            <DialogTrigger asChild>
              <button
                type="button"
                className="absolute bottom-4 right-4 inline-flex h-10 items-center gap-2 rounded-full bg-card/95 px-4 text-[12.5px] font-semibold text-foreground shadow-md transition hover:bg-card"
              >
                <Images size={16} aria-hidden="true" /> See all {images.length} photos
              </button>
            </DialogTrigger>
          ) : null}
        </div>
        <DialogContent className="max-h-[90vh] max-w-6xl overflow-y-auto rounded-[28px] p-5 sm:p-7">
          <DialogHeader>
            <DialogTitle>Home photos</DialogTitle>
            <DialogDescription>{listing.title}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {images.map((image, index) => (
              <img
                key={image.url}
                src={image.url}
                alt={image.alt}
                loading={index < 4 ? "eager" : "lazy"}
                className={`w-full rounded-2xl object-cover ${index % 3 === 0 ? "sm:col-span-2" : ""}`}
              />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function HomeFactRows({ rows }: { rows: [string, string | null | undefined][] }) {
  const shown = rows.filter((row): row is [string, string] => knownHomeFact(row[1]));
  if (!shown.length) return null;
  return (
    <dl className="mt-1 grid gap-x-8 text-[13px] sm:grid-cols-2">
      {shown.map(([label, value]) => (
        <div key={label} className="min-w-0 border-b border-border/60 py-3">
          <dt className="text-[12px] text-muted-foreground">{label}</dt>
          <dd className="mt-1 min-w-0 break-words text-left font-medium leading-6 [overflow-wrap:anywhere]">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Zillow-style "Facts & features", grouped, showing only what's known. */
function HomeFactsAndFeatures({
  listing,
  details,
}: {
  listing: ClassifiedDetail;
  details: ReturnType<typeof homeRentalDetails>;
}) {
  const groups: [string, [string, string | null | undefined][]][] = [
    [
      "Interior",
      [
        ["Bedrooms", details.bedrooms],
        ["Bathrooms", details.bathrooms],
        ["Living area", details.squareFeet],
        ["Heating", details.heating],
        ["Cooling", details.cooling],
        ["Appliances", details.appliancesIncluded],
        ["Flooring", details.floorCoverings],
        ["Basement", details.basementType],
      ],
    ],
    [
      "Property",
      [
        ["Lot size", details.acreage],
        ["Parking", details.garageParking],
        ["Yard", details.yard],
        ["Exterior", details.exteriorMaterial],
        ["Special features", details.specialFeatures],
      ],
    ],
    [
      "Construction",
      [
        ["Home type", details.propertyType],
        ["Year built", details.yearBuilt],
      ],
    ],
    [
      "Community & HOA",
      [
        ["Community", details.community?.name],
        ["HOA fees", details.hoaFees],
        ["School district", details.schoolDistrict],
        ...(!listing.externalHome
          ? ([["Listed by", details.sellerType]] as [string, string][])
          : []),
      ],
    ],
  ];
  const formatted = readableHomeFacts(groups, details.amenities);
  const shown = formatted.groups;
  return (
    <div>
      <h2 className="text-[21px] font-bold">Facts &amp; features</h2>
      {shown.length ? (
        <div className="mt-2 space-y-6">
          {shown.map(([title, rows]) => (
            <section key={title}>
              <h3 className="mt-4 rounded-lg bg-[#edf1f4] px-3 py-2.5 text-[14px] font-bold">
                {title}
              </h3>
              <HomeFactRows rows={rows} />
            </section>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-[13px] text-muted-foreground">
          No additional facts were included with this listing.
        </p>
      )}
      {formatted.links.length ? (
        <div className="mt-5 flex flex-wrap gap-3">
          {formatted.links.map((link) => (
            <a
              key={link.url}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold text-primary hover:underline"
            >
              {link.label}
              <ArrowSquareOut size={15} />
            </a>
          ))}
        </div>
      ) : null}
      {!listing.externalHome ? (
        <p className="mt-6 text-[12px] text-muted-foreground">
          Don&apos;t see something? Ask the seller before you tour or make an offer.
        </p>
      ) : null}
    </div>
  );
}

function HomeHistory({ details }: { details: ReturnType<typeof homeRentalDetails> }) {
  return (
    <div className="space-y-9">
      {details.priceHistory.length > 0 ? (
        <section>
          <h2 className="text-[21px] font-bold">Price history</h2>
          <table className="mt-4 w-full text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
              <tr className="border-b border-border/70">
                <th className="py-2 font-semibold">Date</th>
                <th className="py-2 font-semibold">Event</th>
                <th className="py-2 text-right font-semibold">Price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {details.priceHistory.map((item, index) => (
                <tr key={`${item.label}-${index}`}>
                  <td className="py-2.5 text-muted-foreground">{item.date ?? "—"}</td>
                  <td className="py-2.5">{item.label}</td>
                  <td className="numeric py-2.5 text-right font-semibold">
                    {wholeDollars(item.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
      {details.taxHistory.length > 0 ? (
        <section>
          <h2 className="text-[21px] font-bold">Public tax history</h2>
          <table className="mt-4 w-full text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
              <tr className="border-b border-border/70">
                <th className="py-2 font-semibold">Year</th>
                <th className="py-2 text-right font-semibold">Property taxes</th>
                <th className="py-2 text-right font-semibold">Tax assessment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {details.taxHistory.map((item, index) => (
                <tr key={`${item.date ?? "tax"}-${index}`}>
                  <td className="py-2.5 text-muted-foreground">{item.date ?? "—"}</td>
                  <td className="numeric py-2.5 text-right font-semibold">
                    {item.amount != null ? wholeDollars(item.amount) : "—"}
                  </td>
                  <td className="numeric py-2.5 text-right">
                    {item.value != null ? wholeDollars(item.value) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
      {details.zestimate != null || details.rentZestimate != null ? (
        <section>
          <h2 className="text-[21px] font-bold">Market estimates</h2>
          <HomeFactRows
            rows={[
              [
                "Estimated value",
                details.zestimate != null ? wholeDollars(details.zestimate) : null,
              ],
              [
                "Estimated rent",
                details.rentZestimate != null ? `${wholeDollars(details.rentZestimate)}/mo` : null,
              ],
            ]}
          />
        </section>
      ) : null}
    </div>
  );
}

/** Continuous home sections with a sticky jump menu; no content is hidden behind tabs. */
function HomeDetailSections({
  listing,
  description,
  locationQuery,
  details,
}: {
  listing: ClassifiedDetail;
  description: string;
  locationQuery: string;
  details: ReturnType<typeof homeRentalDetails>;
}) {
  const hasHistory =
    details.priceHistory.length > 0 ||
    details.taxHistory.length > 0 ||
    details.zestimate != null ||
    details.rentZestimate != null;
  const { photoFirst } = useListingDetailRuntime();
  const [active, setActive] = useState("overview");
  const [headerOffset, setHeaderOffset] = useState(photoFirst ? 0 : 220);
  const sectionRoot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const header =
      document.querySelector("header.sticky") ?? document.querySelector(".native-detail-safe-area");
    if (!header) return;
    const measure = () => setHeaderOffset(header.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const sections = Array.from(
      sectionRoot.current?.querySelectorAll<HTMLElement>("[data-home-section]") ?? [],
    );
    const update = () => {
      const passed = sections.filter(
        (section) => section.getBoundingClientRect().top <= headerOffset + 100,
      );
      const current = passed[passed.length - 1] ?? sections[0];
      if (current) setActive(current.id.replace("home-", ""));
    };
    window.addEventListener("scroll", update, { passive: true });
    update();
    return () => window.removeEventListener("scroll", update);
  }, [headerOffset]);
  const links = [
    ["overview", "Overview"],
    ["facts", "Facts & features"],
    ...(hasHistory ? [["history", "Price & tax history"]] : []),
    ...(!details.isRental ? [["payment", "Payment calculator"]] : []),
    ["neighborhood", "Neighborhood"],
  ];
  const utilities = details.utilities.length
    ? details.utilities.map(({ label, paidBy }) => `${label}: ${paidBy}`).join(" · ")
    : details.utilitiesText;
  const rentalTerms: [string, string | null | undefined][] = [
    ["Available", details.availability],
    ["Lease length", details.leaseLength],
    ["Security deposit", details.securityDeposit],
    ["Pet deposit", details.petDeposit],
    ["Monthly pet fee", details.monthlyPetFee],
    ["Pets", details.pets],
    ["Smoking", details.smoking],
    ["Utilities", utilities],
  ];
  const mapLocation = homeMapLocation(listing);
  const schools = listing.externalHome?.schools?.filter(knownHomeFact) ?? [];
  const sectionStyle = { scrollMarginTop: headerOffset + 76 };
  return (
    <div ref={sectionRoot} className="min-w-0">
      <nav
        aria-label="Home information"
        style={{ top: headerOffset }}
        className="no-scrollbar sticky z-20 -mx-1 flex gap-5 overflow-x-auto border-b border-border bg-background/95 px-1 backdrop-blur"
      >
        {links.map(([id, label]) => (
          <a
            key={id}
            href={`#home-${id}`}
            onClick={() => setActive(id)}
            aria-current={active === id ? "location" : undefined}
            className={`shrink-0 border-b-[3px] py-4 text-[13px] font-semibold transition ${active === id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-primary"}`}
          >
            {label}
          </a>
        ))}
      </nav>
      <section
        id="home-overview"
        data-home-section
        style={sectionStyle}
        className="border-b border-border/70 py-7"
      >
        <h2 className="text-[23px] font-bold tracking-tight">
          {details.isRental ? "About this rental" : "About this home"}
        </h2>
        <p className="mt-4 whitespace-pre-line text-[14px] leading-7 text-muted-foreground">
          {description ||
            (listing.externalHome
              ? "No description was included with this listing."
              : "The seller hasn't added a description yet.")}
        </p>
        {knownHomeFact(details.openHouse) ? (
          <p className="mt-5 rounded-xl bg-[#e4f1fb] px-4 py-3 text-[13px]">
            <strong>Open house:</strong> {details.openHouse}
          </p>
        ) : null}
        {details.isRental ? (
          <div className="mt-7">
            <h3 className="text-[17px] font-bold">Rental terms</h3>
            <HomeFactRows rows={rentalTerms} />
          </div>
        ) : null}
      </section>
      <section
        id="home-facts"
        data-home-section
        style={sectionStyle}
        className="border-b border-border/70 py-7"
      >
        <HomeFactsAndFeatures listing={listing} details={details} />
      </section>
      {hasHistory ? (
        <section
          id="home-history"
          data-home-section
          style={sectionStyle}
          className="border-b border-border/70 py-7"
        >
          <HomeHistory details={details} />
        </section>
      ) : null}
      {!details.isRental ? (
        <section
          id="home-payment"
          data-home-section
          style={sectionStyle}
          className="border-b border-border/70 py-7"
        >
          <HomePaymentCalculator
            key={listing.id}
            priceCents={listing.priceCents}
            annualTax={details.taxHistory[0]?.amount}
          />
        </section>
      ) : null}
      <section id="home-neighborhood" data-home-section style={sectionStyle} className="py-7">
        <h2 className="text-[23px] font-bold tracking-tight">Location &amp; neighborhood</h2>
        <p className="mt-2 text-[13px] text-muted-foreground">{mapLocation.label}</p>
        <div className="mt-4 overflow-hidden rounded-2xl border border-border/70">
          <ListingMapEmbed
            locationQuery={locationQuery}
            title={mapLocation.exact ? "Property address map" : "Home area map"}
            className="h-[320px] sm:h-[360px]"
          />
        </div>
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${locationQuery}`}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold text-primary hover:underline"
        >
          <MapPin size={17} />
          Get directions <ArrowSquareOut size={14} />
        </a>
        <h3 className="mt-6 text-[20px] font-bold">Getting around</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${locationQuery}&travelmode=walking`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 text-[13px] font-semibold text-primary"
          >
            Explore walking routes <ArrowSquareOut size={17} />
          </a>
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${locationQuery}&travelmode=bicycling`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 text-[13px] font-semibold text-primary"
          >
            Explore bike routes <ArrowSquareOut size={17} />
          </a>
        </div>
        <h3 className="mt-7 text-[20px] font-bold">Nearby schools</h3>
        {schools.length || knownHomeFact(details.schoolDistrict) ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(schools.length ? schools : [details.schoolDistrict]).map((name) => (
              <div key={name} className="rounded-2xl border border-border bg-card p-4">
                <Buildings size={23} className="text-primary" />
                <p className="mt-2 text-[14px] font-semibold">{name}</p>
                <p className="mt-1 text-[12px] text-muted-foreground">
                  {schools.length ? "School named in the listing" : "School district"}
                </p>
              </div>
            ))}
          </div>
        ) : null}
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`schools near ${mapLocation.label}`)}`}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold text-primary hover:underline"
        >
          Explore nearby schools <ArrowSquareOut size={14} />
        </a>
        <p className="text-[12px] leading-5 text-muted-foreground">
          Confirm school assignments and enrollment with the district.
        </p>
      </section>
    </div>
  );
}

/**
 * The contact card for a partner (feed) home: who listed it, a way to reach
 * them through the original listing, and a payment estimate for sales.
 */
function PartnerHomeContactCard({
  listing,
  isRental,
}: {
  listing: ClassifiedDetail;
  isRental: boolean;
}) {
  const { onContact: trackSellerContact } = useListingDetailRuntime();
  const listedBy = listing.externalHome?.listedBy;
  const sourceUrl = listing.externalHome?.sourceUrl;
  const payment = isRental ? 0 : estimatedMonthlyPayment(listing.priceCents);
  return (
    <section className="soft-card p-5 sm:p-6">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        Listed by
      </p>
      <div className="mt-3 flex items-start gap-3">
        <EmployerTile name={listedBy?.brokerName || listedBy?.agentName || "Listing agent"} />
        <div className="min-w-0 text-[12.5px]">
          <p className="text-[15px] font-bold">{listedBy?.agentName || "Listing agent"}</p>
          {listedBy?.brokerName ? <p className="mt-0.5">{listedBy.brokerName}</p> : null}
          {listedBy?.agentPhone || listedBy?.brokerPhone ? (
            <a
              href={`tel:${(listedBy.agentPhone || listedBy.brokerPhone)!.replace(/[^\d+]/g, "")}`}
              onClick={() => trackSellerContact("call", listing)}
              className="mt-1 inline-flex items-center gap-1 font-semibold text-primary hover:underline"
            >
              <Phone size={13} aria-hidden="true" /> {listedBy.agentPhone || listedBy.brokerPhone}
            </a>
          ) : null}
        </div>
      </div>
      <SinceAndStrength
        seller={listing.seller}
        checks={[
          Boolean(listedBy?.agentName),
          Boolean(listedBy?.brokerName),
          Boolean(listedBy?.agentPhone || listedBy?.brokerPhone),
          Boolean(sourceUrl),
          Boolean(listing.description),
        ]}
      />
      {sourceUrl ? (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          onClick={() => trackSellerContact("apply_external", listing)}
          className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0874bd] text-[14.5px] font-bold text-white transition hover:bg-[#0665a5]"
        >
          Request a tour
        </a>
      ) : null}
      {sourceUrl || listedBy?.agentPhone || listedBy?.brokerPhone ? (
        <a
          href={
            listedBy?.agentPhone || listedBy?.brokerPhone
              ? `tel:${(listedBy.agentPhone || listedBy.brokerPhone)!.replace(/[^\d+]/g, "")}`
              : (sourceUrl ?? undefined)
          }
          target={listedBy?.agentPhone || listedBy?.brokerPhone ? undefined : "_blank"}
          rel="noopener noreferrer nofollow"
          onClick={() =>
            trackSellerContact(
              listedBy?.agentPhone || listedBy?.brokerPhone ? "call" : "apply_external",
              listing,
            )
          }
          className="mt-2.5 flex h-12 w-full items-center justify-center rounded-xl border border-[#0874bd] bg-white text-[14.5px] font-bold text-[#0874bd] transition hover:bg-[#eef6fb]"
        >
          Contact agent
        </a>
      ) : null}
      {payment > 0 ? (
        <a href="#home-payment" className="mt-5 block rounded-2xl bg-[#eef6fb] px-4 py-3.5">
          <p className="text-[12px] text-muted-foreground">Estimated payment</p>
          <p className="numeric mt-0.5 text-[25px] font-extrabold">{wholeDollars(payment)}/mo</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Principal &amp; interest at 20% down, 6.75%, 30-year fixed. Taxes, insurance and HOA are
            extra.
          </p>
          <span className="mt-2 inline-block text-[12px] font-semibold text-primary underline underline-offset-2">
            Customize payment
          </span>
        </a>
      ) : null}
    </section>
  );
}

function HomeListingDetail({
  listing,
  title,
  description,
  handleShare,
}: {
  listing: ClassifiedDetail;
  title: string;
  description: string;
  handleShare: () => Promise<void>;
}) {
  const { onPrint, photoFirst } = useListingDetailRuntime();
  const details = homeRentalDetails(listing, description);
  const mapLocation = homeMapLocation(listing);
  const priceCut = homePriceCut(listing.priceCents, details.priceHistory);
  const price = formatClassifiedPrice(listing.priceCents, { wholeDollars: true });
  const homeTab = details.isRental ? "rent" : "buy";
  const home = listing.home;
  const stats = [
    home?.bedrooms != null
      ? [home.bedrooms === 0 ? "Studio" : String(home.bedrooms), home.bedrooms === 0 ? "" : "beds"]
      : null,
    home?.bathrooms != null ? [String(home.bathrooms), "baths"] : null,
    home?.squareFeet != null ? [home.squareFeet.toLocaleString(), "sqft"] : null,
  ].filter((stat): stat is string[] => stat != null);
  const payment = details.isRental ? 0 : estimatedMonthlyPayment(listing.priceCents);
  const pricePerSqft =
    !details.isRental && home?.squareFeet && listing.priceCents > 0
      ? Math.round(listing.priceCents / 100 / home.squareFeet)
      : null;
  const parkingSummary = homeParkingSummary(details.garageParking, details.amenities);
  const chips: [ReactNode, string, string | null][] = [
    [<House key="t" size={20} />, "Home type", home ? homeTypeNoun(home.propertyType) : null],
    [
      <CalendarBlank key="y" size={20} />,
      "Year built",
      knownHomeFact(details.yearBuilt) ? details.yearBuilt : null,
    ],
    [
      <Ruler key="l" size={20} />,
      "Lot size",
      knownHomeFact(details.acreage) ? details.acreage : null,
    ],
    [
      <Tag key="p" size={20} />,
      "Price per sq ft",
      pricePerSqft ? `$${pricePerSqft.toLocaleString()}` : null,
    ],
    [
      <Buildings key="h" size={20} />,
      "HOA fees",
      knownHomeFact(details.hoaFees) ? details.hoaFees : null,
    ],
    [<Car key="g" size={20} />, "Parking", parkingSummary],
    [
      <PawPrint key="pet" size={20} />,
      "Pets",
      details.isRental && knownHomeFact(details.pets) ? details.pets : null,
    ],
    [
      <CalendarBlank key="a" size={20} />,
      "Availability",
      details.isRental && knownHomeFact(details.availability) ? details.availability : null,
    ],
  ];
  const heartClass =
    "inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

  return (
    <DetailPage className="mx-auto max-w-[1280px] px-4 py-6 sm:px-7 sm:py-8 lg:px-10">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1 text-[11.5px] text-muted-foreground"
      >
        <Link to="/browse" search={{}} className="hover:text-foreground">
          All listings
        </Link>
        <CaretRight size={13} />
        <Link
          to="/browse"
          search={{ category: "other-real-estate", homeMode: "results", homeTab }}
          className="hover:text-foreground"
        >
          Homes
        </Link>
        <CaretRight size={13} />
        <span className="text-foreground">{placeLabel(listing.city, listing.state)}</span>
      </nav>

      <div className="mt-5">
        <HomePhotoCollage listing={listing} />
      </div>

      <div className="native-detail-grid native-home-detail-grid mt-7 grid gap-7 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className={`native-detail-body min-w-0 ${photoFirst ? "" : "space-y-7"}`}>
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-6">
            <div className="min-w-0">
              {details.community && (
                <a
                  href="#community-homes"
                  className="mb-2 inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary hover:underline"
                >
                  Part of the {details.community.name} community
                </a>
              )}
              {priceCut ? (
                <p className="mb-3 inline-flex items-center gap-1.5 rounded-lg bg-[#ffe3df] px-3 py-1.5 text-[12px] font-bold text-[#ac2b23]">
                  Price cut: {wholeDollars(priceCut.amount)}
                  {priceCut.date ? (
                    <span className="font-medium">
                      (
                      {new Date(priceCut.date).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        timeZone: "UTC",
                      })}
                      )
                    </span>
                  ) : null}
                </p>
              ) : null}
              <div className="home-price-summary flex flex-wrap items-end gap-x-7 gap-y-3">
                <p className="home-main-price numeric text-[36px] font-extrabold tracking-[-0.035em] leading-none sm:text-[42px]">
                  {price}
                  {details.isRental && listing.priceCents > 0 ? (
                    <span className="text-[18px] font-semibold text-muted-foreground">/mo</span>
                  ) : null}
                </p>
                {stats.length ? (
                  <dl className="home-summary-stats flex items-end gap-5">
                    {stats.map(([value, label]) => (
                      <div key={label || value} className="flex flex-col-reverse">
                        <dt className="mt-1 text-[12px] text-muted-foreground">{label}</dt>
                        <dd className="numeric text-[28px] font-extrabold tracking-tight leading-none">
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </div>
              <div className="mt-4 flex items-center gap-1">
                <h1 className="text-[19px] font-semibold leading-snug sm:text-[21px]">{title}</h1>
                {listing.externalHome?.address && (
                  <CopyButton
                    value={[
                      listing.externalHome.address,
                      listing.city,
                      listing.state,
                      listing.postalCode,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                    label="Copy address"
                  />
                )}
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted-foreground">
                <MapPin size={15} weight="fill" className="text-primary" /> {listing.city},{" "}
                {listing.state}
                {listing.postalCode ? ` ${listing.postalCode}` : ""}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px]">
                {home ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${details.isRental ? "bg-primary" : "bg-emerald-500"}`}
                    />
                    {homeStatusLabel(home)}
                  </span>
                ) : null}
                {payment > 0 ? (
                  <a
                    href="#home-payment"
                    className="inline-flex items-center gap-2 rounded-full bg-[#e4f1fb] px-3 py-2 text-primary transition hover:bg-[#d3e8f8]"
                  >
                    Est.{" "}
                    <strong className="text-[14px] font-extrabold">
                      {wholeDollars(payment)}/mo
                    </strong>
                    <span className="ml-1 text-[12px] font-semibold underline underline-offset-2">
                      Customize
                    </span>
                  </a>
                ) : null}
                {postedAge(listing.createdAt) && (
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Clock size={14} /> Listed {postedAge(listing.createdAt).toLowerCase()}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <ListingStatsInline listing={listing} />
              {listing.externalHome ? (
                <PartnerHomeHeartButton
                  listingId={listing.id}
                  title={title}
                  className={heartClass}
                />
              ) : (
                <WatchHeartButton
                  productId={listing.productId}
                  productSlug={listing.productSlug}
                  productName={title}
                  isDemo={listing.isMock === true}
                  className={heartClass}
                />
              )}
              <button
                type="button"
                aria-label="Share listing"
                onClick={() => void handleShare()}
                className="grid h-11 w-11 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground"
              >
                <ShareNetwork size={18} />
              </button>
              <DetailQuickActions listing={listing} />
              {onPrint && (
                <button
                  type="button"
                  aria-label="Print listing"
                  onClick={onPrint}
                  disabled={!onPrint}
                  className="hidden h-11 w-11 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground sm:grid"
                >
                  <Printer size={18} />
                </button>
              )}
            </div>
          </header>

          {chips.some(([, , value]) => value) ? (
            <ul
              className="grid auto-rows-[80px] grid-cols-2 gap-3 xl:grid-cols-3"
              aria-label="Home highlights"
            >
              {chips
                .filter((chip): chip is [ReactNode, string, string] => Boolean(chip[2]))
                .map(([icon, label, value]) => (
                  <li
                    key={label}
                    className="flex h-20 min-w-0 items-center gap-3 rounded-[14px] border border-[#e1e6e9] bg-[#f0f3f5] px-3.5 sm:px-4"
                  >
                    <span className="shrink-0 text-primary">{icon}</span>
                    <div className="min-w-0">
                      <p className="text-[11px] leading-4 text-muted-foreground">{label}</p>
                      <p
                        className="mt-1 line-clamp-2 text-[13px] font-semibold leading-5"
                        title={value}
                      >
                        {value}
                      </p>
                    </div>
                  </li>
                ))}
            </ul>
          ) : null}

          <HomeDetailSections
            listing={listing}
            description={description}
            locationQuery={mapLocation.query}
            details={details}
          />
        </div>

        <aside className="min-w-0 space-y-5 lg:sticky lg:top-[240px]">
          {listing.externalHome ? (
            <PartnerHomeContactCard listing={listing} isRental={details.isRental} />
          ) : (
            <>
              <SellerCard listing={listing} />
              <ListingActions
                listing={listing}
                showPaymentCalculator={!details.isRental}
                calculatorVariant="mortgage"
                showPriceHeader={false}
              />
            </>
          )}
          <PageStatsCard listing={listing} />
          <HomeSafetyPanel
            isRental={details.isRental}
            listingId={listing.id}
            isMock={listing.isMock === true}
          />
        </aside>
      </div>

      {!!listing.communityListings?.length && (
        <section id="community-homes" className="mt-14 scroll-mt-24 border-t border-border/70 pt-9">
          <h2 className="text-[23px] font-bold tracking-tight">More Homes in This Community</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Other listings in the {details.community?.name} community
          </p>
          <div className="no-scrollbar mt-5 flex snap-x gap-4 overflow-x-auto pb-2">
            {listing.communityListings.map((related) => (
              <div key={related.id} className="w-[245px] shrink-0 snap-start sm:w-[280px]">
                <ListingCard listing={related} />
              </div>
            ))}
          </div>
        </section>
      )}

      {!!listing.communityFloorplans?.length && (
        <section className="mt-14 border-t border-border/70 pt-9">
          <h2 className="text-[23px] font-bold tracking-tight">Floorplans in This Community</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Available plans from the builder in {details.community?.name}
          </p>
          <div className="no-scrollbar mt-5 flex snap-x gap-4 overflow-x-auto pb-2">
            {listing.communityFloorplans.map((plan) => (
              <div
                key={plan.name}
                className="w-[220px] shrink-0 snap-start overflow-hidden rounded-2xl border border-border/70 bg-card sm:w-[250px]"
              >
                <img src={plan.image} alt={plan.name} className="h-36 w-full object-cover" />
                <div className="p-3.5">
                  <p className="text-[14px] font-bold">{plan.name}</p>
                  <p className="mt-1 text-[12px] text-muted-foreground">
                    {plan.bedrooms} beds · {plan.bathrooms} bath
                    {plan.squareFeet ? ` · ${plan.squareFeet.toLocaleString()} sq ft` : ""}
                  </p>
                  {plan.builderUrl && (
                    <a
                      href={plan.builderUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-primary hover:underline"
                    >
                      HomeBuilder website <CaretRight size={13} />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {listing.externalHome ? <ExternalHomeCredit listing={listing} /> : null}
    </DetailPage>
  );
}

function jobDetails(listing: ClassifiedDetail) {
  const job = listing.job;
  return {
    employerName: job?.employerName ?? listing.seller?.displayName ?? "the employer",
    payRange: job ? formatJobPay(job) : formatUsd(listing.priceCents),
    payType: job?.payType ?? "Ask employer",
    employmentType: job?.employmentType ?? "Ask employer",
    experienceRequired: job?.experienceRequired ?? "Ask employer",
    educationLevel: job?.educationLevel ?? "Ask employer",
    jobSummary: job?.jobSummary ?? listing.description ?? "",
    responsibilities: job?.responsibilities ?? [],
    qualifications: job?.qualifications ?? [],
  };
}

function JobListingDetail({
  listing,
  title,
  locationQuery,
  handleShare,
}: {
  listing: ClassifiedDetail;
  title: string;
  locationQuery: string;
  handleShare: () => Promise<void>;
}) {
  const { onPrint } = useListingDetailRuntime();
  const [activeTab, setActiveTab] = useState<"description" | "specifications" | "map">(
    "description",
  );
  const details = jobDetails(listing);

  return (
    <DetailPage className="mx-auto max-w-[1360px] px-4 py-6 sm:px-7 sm:py-8 lg:px-10">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1 text-[11.5px] text-muted-foreground"
      >
        <Link to="/browse" search={{}} className="hover:text-foreground">
          All listings
        </Link>
        <CaretRight size={13} />
        <Link to="/browse" search={{ category: "jobs" }} className="hover:text-foreground">
          Jobs
        </Link>
        <CaretRight size={13} />
        <span className="text-foreground">{placeLabel(listing.city, listing.state)}</span>
      </nav>

      {/* Shared listing flow: heading, photos and details, with supporting cards on the right. */}
      <div className="native-detail-grid mt-5 grid gap-6 lg:mt-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,370px)] lg:grid-rows-[auto_auto_auto] lg:items-start lg:gap-7">
        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <Gallery listing={listing} />
        </div>

        <header className="border-b border-border/70 pb-5 lg:col-span-2 lg:row-start-1">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-[28px] font-bold leading-tight tracking-tight sm:text-[38px]">
                {title}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] text-muted-foreground">
                <span className="flex items-center gap-1.5 text-primary">
                  <MapPin size={15} weight="fill" /> {placeLabel(listing.city, listing.state)}
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock size={15} /> Posted {postedAge(listing.createdAt).toLowerCase()}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <ListingStatsInline listing={listing} />
              {listing.externalJob ? (
                <PartnerJobHeartButton
                  listingId={listing.id}
                  title={title}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              ) : listing.isMock ? (
                <button
                  type="button"
                  aria-label="Save listing"
                  onClick={() => toast.info("Saving is shown here in the mock listing preview.")}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Heart size={18} />
                </button>
              ) : (
                <WatchHeartButton
                  productId={listing.productId}
                  productSlug={listing.productSlug}
                  productName={title}
                  isDemo={false}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              )}
              <button
                type="button"
                aria-label="Share listing"
                onClick={() => void handleShare()}
                className="grid h-11 w-11 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground"
              >
                <ShareNetwork size={18} />
              </button>
              <DetailQuickActions listing={listing} />
              {onPrint && (
                <button
                  type="button"
                  aria-label="Print listing"
                  onClick={onPrint}
                  disabled={!onPrint}
                  className="hidden h-11 w-11 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground sm:grid"
                >
                  <Printer size={18} />
                </button>
              )}
            </div>
          </div>
          <p className="numeric mt-4 text-[30px] font-bold leading-none text-primary sm:text-[34px]">
            {details.payRange}
          </p>
        </header>

        <div className="min-w-0 space-y-7 lg:col-start-1 lg:row-start-3">
          <section className="soft-card overflow-hidden">
            <div className={listingTabListClass} role="tablist" aria-label="Job information">
              {(["description", "specifications", "map"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab}
                  onClick={() => setActiveTab(tab)}
                  className={listingTabClass(activeTab === tab)}
                >
                  {tab === "specifications"
                    ? "Job specifications"
                    : tab === "map"
                      ? "Map"
                      : "Description"}
                </button>
              ))}
            </div>
            <div className="p-5 sm:p-7">
              {activeTab === "description" && (
                <div>
                  <h2 className="text-[21px] font-bold">Job description</h2>
                  <p className="mt-5 whitespace-pre-line text-[14px] leading-7 text-muted-foreground">
                    {details.jobSummary || "The employer has not added a description yet."}
                  </p>
                  {listing.externalJob ? (
                    // Adzuna only shares the first few hundred characters.
                    <a
                      href={listing.externalJob.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow sponsored"
                      className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-primary hover:underline"
                    >
                      Read full description
                      <ArrowSquareOut size={14} aria-hidden="true" />
                    </a>
                  ) : null}
                  {details.responsibilities.length > 0 && (
                    <div className="mt-8 border-t border-border/70 pt-6">
                      <h3 className="text-[18px] font-bold">Key responsibilities</h3>
                      <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-muted-foreground">
                        {details.responsibilities.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <CheckCircle
                              size={15}
                              weight="fill"
                              className="mt-0.5 shrink-0 text-primary"
                            />{" "}
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {details.qualifications.length > 0 && (
                    <div className="mt-8 border-t border-border/70 pt-6">
                      <h3 className="text-[18px] font-bold">Qualifications</h3>
                      <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-muted-foreground">
                        {details.qualifications.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <CheckCircle
                              size={15}
                              weight="fill"
                              className="mt-0.5 shrink-0 text-primary"
                            />{" "}
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
              {activeTab === "specifications" && (
                <div>
                  <h2 className="text-[21px] font-bold">Job specifications</h2>
                  <dl className="mt-5 divide-y divide-border/70 text-[13px]">
                    {(listing.externalJob
                      ? // Partner jobs: only what Adzuna actually provides.
                        [
                          ["Pay range", details.payRange],
                          [
                            "Pay type",
                            listing.job?.payMin
                              ? listing.job.payEstimated
                                ? "Annual salary (Adzuna estimate)"
                                : "Annual salary"
                              : "Not listed",
                          ],
                          [
                            "Employment type",
                            details.employmentType === "Not specified"
                              ? "Not listed"
                              : details.employmentType,
                          ],
                          ["Category", listing.job?.category || "Not listed"],
                          ["Employer", details.employerName || "Not listed"],
                          ["Location", `${listing.city}, ${listing.state}`],
                          ["Posted", postedAge(listing.createdAt)],
                        ]
                      : [
                          ["Pay range", details.payRange],
                          ["Pay type", details.payType],
                          ["Employment type", details.employmentType],
                          ["Years of experience", details.experienceRequired],
                          ["Education level", details.educationLevel],
                        ]
                    ).map(([label, value]) => (
                      <div key={label} className="flex items-center justify-between gap-4 py-3">
                        <dt>{label}</dt>
                        <dd className="text-right font-semibold text-muted-foreground">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
              {activeTab === "map" && (
                <div>
                  <h2 className="text-[21px] font-bold">Location</h2>
                  <p className="mt-2 text-[13px] text-muted-foreground">
                    {placeLabel(listing.city, listing.state)}
                  </p>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${locationQuery}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-flex items-center gap-1 text-[12.5px] font-semibold text-primary hover:underline"
                  >
                    Get directions <CaretRight size={15} />
                  </a>
                  <div className="mt-4 overflow-hidden rounded-2xl border border-border/70">
                    <iframe
                      title="Job location map"
                      src={`https://www.google.com/maps?q=${locationQuery}&output=embed`}
                      className="h-[320px] w-full"
                      loading="lazy"
                    />
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        <aside className="min-w-0 space-y-5 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-2 lg:row-span-3">
          {listing.externalJob ? (
            <>
              <PartnerEmployerCard listing={listing} employerName={details.employerName} />
              <ListingActions
                listing={listing}
                showPaymentCalculator={false}
                showPriceHeader={false}
                ctaVerb="apply"
              />
              <PageStatsCard listing={listing} />
            </>
          ) : (
            <>
              <SellerCard listing={listing} />
              <ListingActions
                listing={listing}
                showPaymentCalculator={false}
                showPriceHeader={false}
                ctaVerb="apply"
              />
              <PageStatsCard listing={listing} />
            </>
          )}
          <TrustSafetyCard listing={listing} />
        </aside>
      </div>

      {!!listing.employerListings?.length && (
        <section className="mt-14 border-t border-border/70 pt-9">
          <h2 className="text-[23px] font-bold tracking-tight">
            More Jobs from {details.employerName}
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Other open positions from this employer
          </p>
          <div className="no-scrollbar mt-5 flex snap-x gap-4 overflow-x-auto pb-2">
            {listing.employerListings.map((related) => (
              <div key={related.id} className="w-[245px] shrink-0 snap-start sm:w-[280px]">
                <ListingCard listing={related} />
              </div>
            ))}
          </div>
        </section>
      )}
      {listing.externalJob ? <PartnerJobSourceCredit listing={listing} /> : null}
    </DetailPage>
  );
}

/**
 * The profile card for a partner (Adzuna) job, in the seller card's place:
 * the employer (logo, city, where the posting came from) and a link to their
 * other jobs. Applying happens through ListingActions like any external-apply
 * job; Adzuna's terms require the "Jobs by Adzuna" credit linking to them.
 */
function PartnerEmployerCard({
  listing,
  employerName,
}: {
  listing: ClassifiedDetail;
  employerName: string;
}) {
  const name = employerName || listing.title;
  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <EmployerTile name={name} imageUrl={listing.externalJob?.logoUrl} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-bold">{name}</h2>
          </div>
          <div className="mt-3 space-y-1 text-[12px]">
            <p>
              <span className="font-semibold">City:</span> {listing.city}
              {listing.state ? `, ${listing.state}` : ""}
            </p>
            <p>
              <span className="font-semibold">Posted:</span>{" "}
              {new Date(listing.createdAt).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </p>
          </div>
        </div>
      </div>
      <SinceAndStrength
        seller={listing.seller}
        checks={[
          Boolean(listing.externalJob?.logoUrl),
          Boolean(listing.job?.payMin),
          Boolean(listing.job?.employmentType && listing.job.employmentType !== "Not specified"),
          Boolean(listing.job?.category),
          Boolean(listing.employerListings?.length),
        ]}
      />
      <div className="mt-4 border-t border-border/70 pt-4">
        <p className="text-[13px] font-semibold">{name}</p>
        <p className="mt-1 flex items-start gap-1.5 text-[12px] text-primary">
          <MapPin size={14} weight="fill" className="mt-0.5 shrink-0" />
          {placeLabel(listing.city, listing.state)}
        </p>
      </div>
      {employerName ? (
        <Link
          to="/browse"
          search={{ category: "jobs", jobMode: "results", jobEmployer: employerName }}
          className="mt-4 flex items-center justify-center gap-1 border-t border-border/70 pt-4 text-[12.5px] font-semibold text-primary hover:underline"
        >
          All jobs from {employerName} <CaretRight size={13} />
        </Link>
      ) : null}
      {employerName ? <ClaimEmployerPanel listing={listing} employerName={employerName} /> : null}
    </section>
  );
}

/** Required partner attribution, kept at the bottom of the job detail page. */
function PartnerJobSourceCredit({ listing }: { listing: ClassifiedDetail }) {
  if (!listing.externalJob) return null;
  return (
    <footer className="mt-12 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-border/70 py-5 text-center text-[11px] text-muted-foreground">
      <span>
        Jobs by{" "}
        <a
          href="https://www.adzuna.com"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-primary hover:underline"
        >
          Adzuna
        </a>
        .
      </span>
      {listing.externalJob.logoUrl ? <LogoDevCredit /> : null}
    </footer>
  );
}

function serviceDetails(listing: ClassifiedDetail) {
  const service = listing.service;
  return {
    subcategory: service?.subcategory ?? "Ask seller",
    pricing: service?.pricing ?? formatUsd(listing.priceCents),
    serviceArea: service?.serviceArea ?? "Ask seller",
    availability: service?.availability ?? "Ask seller",
    serviceSummary: service?.serviceSummary ?? listing.description ?? "",
    offerings: service?.offerings ?? [],
    reviews: service?.reviews ?? [],
  };
}

function StarRating({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((position) => (
        <Star
          key={position}
          size={14}
          weight={position <= Math.round(rating) ? "fill" : "regular"}
          className={
            position <= Math.round(rating) ? "text-brand-warm" : "text-muted-foreground/40"
          }
        />
      ))}
    </span>
  );
}

/**
 * The seller card's place on a directory business's page: the business, how
 * to reach it, its Google rating and hours when we've looked them up, and a
 * way for the owner to claim it.
 */
function DirectoryBusinessCard({ listing }: { listing: ClassifiedDetail }) {
  const { onContact: trackSellerContact } = useListingDetailRuntime();
  const business = listing.directory!;
  const phone = business.phone;
  const contactLinkClass =
    "inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border text-[12.5px] font-semibold transition-colors hover:border-primary hover:bg-primary/5 hover:text-primary";
  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <EmployerTile name={listing.title} imageUrl={business.logoUrl} />
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold leading-snug">{listing.title}</h2>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {business.trades.slice(0, 3).join(" · ")}
          </p>
          <span
            className={`mt-2 inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${business.claimed ? "bg-primary/10 text-primary" : "bg-secondary"}`}
          >
            {business.claimed ? "Owner verified" : "Unclaimed business"}
          </span>
        </div>
      </div>
      {business.rating != null ? (
        <a
          href={business.googleUrl ?? undefined}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="mt-4 flex items-center gap-2 rounded-xl bg-secondary/50 px-3 py-2.5 text-[12.5px] hover:bg-secondary"
        >
          <StarRating rating={business.rating} />
          <span className="font-semibold">{business.rating.toFixed(1)}</span>
          <span className="text-muted-foreground">
            {business.reviewCount != null ? `${business.reviewCount} reviews ` : ""}on Google
          </span>
        </a>
      ) : null}
      {listing.service?.businessAddress ? (
        <p className="mt-4 flex items-start gap-1.5 text-[12px] leading-relaxed text-primary">
          <MapPin size={14} weight="fill" className="mt-0.5 shrink-0" />
          {listing.service.businessAddress}
        </p>
      ) : null}
      <SinceAndStrength
        seller={listing.seller}
        checks={[
          Boolean(business.logoUrl),
          Boolean(phone),
          Boolean(business.claimed),
          business.rating != null,
          Boolean(listing.service?.businessAddress || listing.service?.licenseNumber),
        ]}
      />
      <div className="mt-4 grid gap-2">
        {phone ? (
          <a
            href={`tel:${phone.replace(/[^\d+]/g, "")}`}
            onClick={() => trackSellerContact("call", listing)}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-nav-accent text-[14.5px] font-semibold text-primary transition-opacity hover:opacity-90"
          >
            <Phone size={17} aria-hidden="true" /> Call {phone}
          </a>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          {business.website ? (
            <a
              href={business.website}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className={contactLinkClass}
            >
              <Globe size={15} aria-hidden="true" /> Website
            </a>
          ) : null}
          {business.email ? (
            <a
              href={`mailto:${business.email}?subject=${encodeURIComponent("Found you on Bluebird")}`}
              onClick={() => trackSellerContact("email", listing)}
              className={contactLinkClass}
            >
              <EnvelopeSimple size={15} aria-hidden="true" /> Email
            </a>
          ) : null}
        </div>
      </div>
      {business.hours.length ? (
        <div className="mt-5 border-t border-border/70 pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            Hours
          </p>
          <dl className="mt-2 space-y-1 text-[12px]">
            {business.hours.map(({ day, hours }) => (
              <div key={day} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{day}</dt>
                <dd className="text-right font-medium">{hours}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
      <ClaimBusinessPanel listing={listing} />
    </section>
  );
}

/** Attribution for directory data (Foursquare OS Places, Apache 2.0). */
function DirectoryCredit({ withLogo = false }: { withLogo?: boolean }) {
  return (
    <footer className="mt-12 border-t border-border/70 py-5 text-center text-[11px] text-muted-foreground">
      Business details from{" "}
      <a
        href="https://docs.foursquare.com/data-products/docs/access-fsq-os-places"
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold text-primary hover:underline"
      >
        Foursquare Open Source Places
      </a>{" "}
      (Apache 2.0). Confirm hours, prices and licensing directly with the business.
      {withLogo ? (
        <span className="ml-2">
          <LogoDevCredit />
        </span>
      ) : null}
    </footer>
  );
}

function ServiceListingDetail({
  listing,
  title,
  locationQuery,
  handleShare,
}: {
  listing: ClassifiedDetail;
  title: string;
  locationQuery: string;
  handleShare: () => Promise<void>;
}) {
  const { onPrint } = useListingDetailRuntime();
  const [activeTab, setActiveTab] = useState<"description" | "reviews" | "map">("description");
  const details = serviceDetails(listing);
  const seller = listing.seller;

  return (
    <DetailPage className="mx-auto max-w-[1360px] px-4 py-6 sm:px-7 sm:py-8 lg:px-10">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1 text-[11.5px] text-muted-foreground"
      >
        <Link to="/browse" search={{}} className="hover:text-foreground">
          All listings
        </Link>
        <CaretRight size={13} />
        <Link to="/browse" search={{ category: "services" }} className="hover:text-foreground">
          Services
        </Link>
        <CaretRight size={13} />
        <span className="text-foreground">{placeLabel(listing.city, listing.state)}</span>
      </nav>

      {/* Shared listing flow: heading, photos and details, with supporting cards on the right. */}
      <div className="native-detail-grid mt-5 grid gap-6 lg:mt-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,370px)] lg:grid-rows-[auto_auto_auto] lg:items-start lg:gap-7">
        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <Gallery listing={listing} />
        </div>

        <header className="border-b border-border/70 pb-5 lg:col-span-2 lg:row-start-1">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-[28px] font-bold leading-tight tracking-tight sm:text-[38px]">
                {title}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] text-muted-foreground">
                <span className="flex items-center gap-1.5 text-primary">
                  <MapPin size={15} weight="fill" /> {placeLabel(listing.city, listing.state)}
                </span>
                {listing.directory ? (
                  <span className="flex items-center gap-1.5">
                    <Wrench size={15} /> {listing.service?.subcategory}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <Clock size={15} /> Posted {postedAge(listing.createdAt).toLowerCase()}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <ListingStatsInline listing={listing} />
              {listing.directory ? (
                <PartnerJobHeartButton
                  listingId={listing.id}
                  title={title}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              ) : listing.isMock ? (
                <button
                  type="button"
                  aria-label="Save listing"
                  onClick={() => toast.info("Saving is shown here in the mock listing preview.")}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Heart size={18} />
                </button>
              ) : (
                <WatchHeartButton
                  productId={listing.productId}
                  productSlug={listing.productSlug}
                  productName={title}
                  isDemo={false}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              )}
              <button
                type="button"
                aria-label="Share listing"
                onClick={() => void handleShare()}
                className="grid h-11 w-11 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground"
              >
                <ShareNetwork size={18} />
              </button>
              <DetailQuickActions listing={listing} />
              {onPrint && (
                <button
                  type="button"
                  aria-label="Print listing"
                  onClick={onPrint}
                  disabled={!onPrint}
                  className="hidden h-11 w-11 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground sm:grid"
                >
                  <Printer size={18} />
                </button>
              )}
            </div>
          </div>
          <p className="numeric mt-4 text-[30px] font-bold leading-none text-primary sm:text-[34px]">
            {details.pricing}
          </p>
        </header>

        <div className="min-w-0 space-y-7 lg:col-start-1 lg:row-start-3">
          <section className="soft-card overflow-hidden">
            <div className={listingTabListClass} role="tablist" aria-label="Service information">
              {(["description", "reviews", "map"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab}
                  onClick={() => setActiveTab(tab)}
                  className={listingTabClass(activeTab === tab)}
                >
                  {tab === "reviews" ? "Reviews" : tab === "map" ? "Map" : "Description"}
                </button>
              ))}
            </div>
            <div className="p-5 sm:p-7">
              {activeTab === "description" && (
                <div>
                  <h2 className="text-[21px] font-bold">Description</h2>
                  <p className="mt-5 whitespace-pre-line text-[14px] leading-7 text-muted-foreground">
                    {details.serviceSummary ||
                      (listing.directory
                        ? "This business hasn't added a description on Bluebird yet. If it's yours, claim it to add your services, photos and prices."
                        : "The seller has not added a description yet.")}
                  </p>
                  {details.offerings.length > 0 && (
                    <div className="mt-8 border-t border-border/70 pt-6">
                      <h3 className="text-[18px] font-bold">What's included</h3>
                      <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-muted-foreground">
                        {details.offerings.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <CheckCircle
                              size={15}
                              weight="fill"
                              className="mt-0.5 shrink-0 text-primary"
                            />{" "}
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="mt-8 border-t border-border/70 pt-6">
                    <h3 className="text-[18px] font-bold">Service details</h3>
                    <dl className="mt-3 divide-y divide-border/70 text-[13px]">
                      {(listing.directory
                        ? [
                            ["Services", listing.directory.trades.join(", ")],
                            ["Address", listing.service?.businessAddress ?? listing.city],
                            ...(listing.directory.phone
                              ? [["Phone", listing.directory.phone]]
                              : []),
                            ...(listing.directory.website
                              ? [
                                  [
                                    "Website",
                                    listing.directory.website
                                      .replace(/^https?:\/\/(www\.)?/, "")
                                      .replace(/\/$/, ""),
                                  ],
                                ]
                              : []),
                          ]
                        : [
                            ["Subcategory", details.subcategory],
                            ["Service area", details.serviceArea],
                            ["Availability", details.availability],
                          ]
                      ).map(([label, value]) => (
                        <div key={label} className="flex items-center justify-between gap-4 py-3">
                          <dt>{label}</dt>
                          <dd className="text-right font-semibold text-muted-foreground">
                            {value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </div>
              )}
              {activeTab === "reviews" && (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-[21px] font-bold">Customer reviews</h2>
                      {seller?.ratingAverage != null && (
                        <p className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
                          <StarRating rating={seller.ratingAverage} />
                          {seller.ratingAverage.toFixed(1)} · {seller.reviewCount} review
                          {seller.reviewCount === 1 ? "" : "s"}
                        </p>
                      )}
                    </div>
                  </div>
                  {listing.directory ? (
                    <p className="mt-5 text-[13px] leading-relaxed text-muted-foreground">
                      {listing.directory.rating != null && listing.directory.googleUrl ? (
                        <>
                          Rated {listing.directory.rating.toFixed(1)} on Google
                          {listing.directory.reviewCount
                            ? ` from ${listing.directory.reviewCount} reviews`
                            : ""}
                          .{" "}
                          <a
                            href={listing.directory.googleUrl}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="font-semibold text-primary hover:underline"
                          >
                            Read the reviews on Google
                          </a>
                        </>
                      ) : (
                        "No Bluebird reviews yet for this business."
                      )}
                    </p>
                  ) : details.reviews.length === 0 ? (
                    <p className="mt-5 text-[13px] text-muted-foreground">
                      No reviews yet. Be the first to leave feedback after working with this seller.
                    </p>
                  ) : (
                    <ul className="mt-5 space-y-4">
                      {details.reviews.map((review) => (
                        <li
                          key={`${review.author}-${review.date}`}
                          className="rounded-2xl border border-border/70 bg-secondary/35 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-[12px] font-semibold text-primary-foreground">
                                {review.author.slice(0, 1).toUpperCase()}
                              </span>
                              <span className="text-[13px] font-semibold">{review.author}</span>
                            </div>
                            <span className="text-[11.5px] text-muted-foreground">
                              {new Date(review.date).toLocaleDateString("en-US", {
                                month: "numeric",
                                day: "numeric",
                                year: "numeric",
                              })}
                            </span>
                          </div>
                          <div className="mt-2">
                            <StarRating rating={review.rating} />
                          </div>
                          <p className="mt-2 text-[13.5px] font-semibold">{review.title}</p>
                          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                            {review.body}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {activeTab === "map" && (
                <div>
                  <h2 className="text-[21px] font-bold">Location</h2>
                  <p className="mt-2 text-[13px] text-muted-foreground">
                    {listing.service?.businessAddress ?? `${listing.city}, ${listing.state}`}
                  </p>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(listing.service?.businessAddress ?? `${listing.city}, ${listing.state}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-flex items-center gap-1 text-[12.5px] font-semibold text-primary hover:underline"
                  >
                    Get directions <CaretRight size={15} />
                  </a>
                  <div className="mt-4 overflow-hidden rounded-2xl border border-border/70">
                    <iframe
                      title="Service location map"
                      src={`https://www.google.com/maps?q=${encodeURIComponent(listing.service?.businessAddress ?? `${listing.city}, ${listing.state}`)}&output=embed`}
                      className="h-[320px] w-full"
                      loading="lazy"
                    />
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        <aside className="min-w-0 space-y-5 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-2 lg:row-span-3">
          {listing.directory ? (
            <DirectoryBusinessCard listing={listing} />
          ) : (
            <>
              <SellerCard listing={listing} />
              <ListingActions
                listing={listing}
                showPaymentCalculator={false}
                showPriceHeader={false}
              />
            </>
          )}
          <PageStatsCard listing={listing} />
          <TrustSafetyCard listing={listing} />
        </aside>
      </div>
      {listing.directory ? <DirectoryCredit withLogo={Boolean(listing.directory.logoUrl)} /> : null}
    </DetailPage>
  );
}

function GeneralListingDetail({
  listing,
  title,
  condition,
  itemDetails: savedItemDetails,
  description,
  locationQuery,
  handleShare,
}: {
  listing: ClassifiedDetail;
  title: string;
  condition: string;
  itemDetails: Record<string, string>;
  description: string;
  locationQuery: string;
  handleShare: () => Promise<void>;
}) {
  const { onPrint, photoFirst } = useListingDetailRuntime();
  const [activeTab, setActiveTab] = useState<"description" | "location">("description");
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);

  const itemDetails = listing.catalogBrand
    ? { ...savedItemDetails, brand: listing.catalogBrand }
    : savedItemDetails;
  const subcategoryField = classifiedSubcategoryField(listing.categorySlug ?? "general");
  const subcategory = itemDetails[subcategoryField.key];
  const fieldLabels = new Map(
    fieldsForClassifiedItem(listing.categorySlug ?? "general").map((field) => [
      field.key,
      field.label,
    ]),
  );

  fieldLabels.set(
    "brand",
    listing.categorySlug === "books-media" ? "Publisher / edition" : "Brand",
  );

  return (
    <DetailPage className="mx-auto max-w-[1360px] px-4 py-6 sm:px-7 sm:py-8 lg:px-10">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1 text-[11.5px] text-muted-foreground"
      >
        <Link to="/browse" search={{}} className="hover:text-foreground">
          All listings
        </Link>
        <CaretRight size={13} />
        {listing.categorySlug && (
          <>
            <Link
              to="/browse"
              search={{ category: listing.categorySlug }}
              className="hover:text-foreground"
            >
              {listing.categoryName}
            </Link>
            <CaretRight size={13} />
          </>
        )}
        {subcategory && listing.categorySlug !== "firearms" && (
          <>
            <Link
              to="/browse"
              search={classifiedSubcategorySearch(listing.categorySlug ?? "general", subcategory)}
              className="hover:text-foreground"
            >
              {subcategory}
            </Link>
            <CaretRight size={13} />
          </>
        )}
        <span className="text-foreground">
          {listing.externalMerchandise
            ? gunsComProfile.name
            : placeLabel(listing.city, listing.state)}
        </span>
      </nav>

      {/* Shared listing flow: heading, photos and details, with supporting cards on the right. */}
      <div className="native-detail-grid mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,370px)] lg:grid-rows-[auto_auto_auto] lg:items-start lg:gap-7">
        <header className="border-b border-border/70 pb-5 lg:col-span-2 lg:row-start-1">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-[28px] font-bold leading-tight tracking-tight sm:text-[36px]">
                {title}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[12.5px] text-muted-foreground">
                <span className="flex items-center gap-1.5 text-primary">
                  {listing.externalMerchandise ? (
                    <Globe size={15} />
                  ) : (
                    <MapPin size={15} weight="fill" />
                  )}{" "}
                  {listing.externalMerchandise
                    ? gunsComProfile.name
                    : placeLabel(listing.city, listing.state)}
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock size={15} /> {listing.externalMerchandise ? "Added" : "Posted"}{" "}
                  {postedAge(listing.createdAt).toLowerCase()}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <ListingStatsInline listing={listing} />
              {listing.externalPet || listing.externalMerchandise ? (
                <PartnerJobHeartButton
                  listingId={listing.id}
                  title={title}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              ) : listing.isMock ? (
                <button
                  type="button"
                  aria-label="Save listing"
                  onClick={() => toast.info("Saving is shown here in the mock listing preview.")}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Heart size={18} />
                </button>
              ) : (
                <WatchHeartButton
                  productId={listing.productId}
                  productSlug={listing.productSlug}
                  productName={title}
                  isDemo={false}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              )}
              <button
                type="button"
                aria-label="Share listing"
                onClick={() => void handleShare()}
                className="grid h-11 w-11 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground"
              >
                <ShareNetwork size={18} />
              </button>
              <DetailQuickActions listing={listing} />
              {onPrint && (
                <button
                  type="button"
                  aria-label="Print listing"
                  onClick={onPrint}
                  disabled={!onPrint}
                  className="hidden h-11 w-11 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground sm:grid"
                >
                  <Printer size={18} />
                </button>
              )}
            </div>
          </div>
          {!photoFirst && (
            <div className="mt-3 lg:hidden">
              <GeneralListingPrice listing={listing} />
            </div>
          )}
        </header>
        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <Gallery listing={listing} />
        </div>

        <div className="min-w-0 space-y-7 lg:col-start-1 lg:row-start-3">
          <section className="soft-card overflow-hidden">
            <div className={listingTabListClass} role="tablist" aria-label="Listing information">
              {(listing.externalMerchandise
                ? (["description"] as const)
                : (["description", "location"] as const)
              ).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab}
                  onClick={() => setActiveTab(tab)}
                  className={listingTabClass(activeTab === tab)}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="p-5 sm:p-7">
              {activeTab === "description" ? (
                <div>
                  <div
                    className={
                      !descriptionExpanded && description.length > 560
                        ? "relative max-h-[300px] overflow-hidden"
                        : "relative overflow-hidden"
                    }
                  >
                    <h2 className="text-[21px] font-bold">Description</h2>
                    {condition && (
                      <div className="mt-5">
                        <p className="text-[13px] font-semibold">Condition</p>
                        <span className="mt-2 inline-flex rounded-xl bg-secondary px-4 py-2 text-[13px] font-semibold shadow-sm">
                          {condition}
                        </span>
                      </div>
                    )}
                    {Object.keys(itemDetails).length > 0 && (
                      <div className="mt-5 grid gap-3 sm:grid-cols-2">
                        {Object.entries(itemDetails).map(([key, value]) => (
                          <div key={key} className="rounded-xl bg-secondary/55 px-4 py-3">
                            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                              {fieldLabels.get(key) ??
                                key
                                  .replace(/[A-Z]/g, (letter) => ` ${letter}`)
                                  .replace(/^./, (letter) => letter.toUpperCase())}
                            </p>
                            <p className="mt-1 text-[13px] font-semibold">{value}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    {listing.pet ? <PetDetails pet={listing.pet} /> : null}
                    <p className="mt-6 whitespace-pre-line text-[14px] leading-7 text-muted-foreground">
                      {description || "The seller has not added a description yet."}
                    </p>
                    {listing.externalMerchandise ? (
                      <>
                        <MerchandiseDetails listing={listing} />
                        <a
                          href={listing.externalMerchandise.buyUrl}
                          target="_blank"
                          rel="sponsored nofollow noopener noreferrer"
                          className="mt-6 inline-flex items-center gap-2 rounded-full border border-border px-5 py-3 text-sm font-semibold text-primary hover:bg-secondary"
                        >
                          View item on Guns.com <ArrowSquareOut size={16} />
                        </a>
                      </>
                    ) : null}
                    {!descriptionExpanded && description.length > 560 && (
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-card to-transparent" />
                    )}
                  </div>
                  {description.length > 560 && (
                    <button
                      type="button"
                      onClick={() => setDescriptionExpanded((expanded) => !expanded)}
                      className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-primary hover:underline"
                    >
                      {descriptionExpanded ? "Show less" : "See more"}{" "}
                      <CaretDown size={15} className={descriptionExpanded ? "rotate-180" : ""} />
                    </button>
                  )}
                </div>
              ) : (
                <div>
                  <h2 className="text-[21px] font-bold">Map</h2>
                  <div className="mt-5 overflow-hidden rounded-2xl border border-border/70 bg-secondary/45">
                    <ListingMapEmbed locationQuery={locationQuery} title="Listing location map" />
                    <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-3">
                        <MapTrifold
                          size={25}
                          weight="duotone"
                          className="mt-0.5 shrink-0 text-primary"
                        />
                        <div>
                          <p className="font-semibold">{placeLabel(listing.city, listing.state)}</p>
                          <p className="mt-1 text-[12px] text-muted-foreground">
                            Approximate public location. Confirm the exact pickup or meeting
                            location with the seller before you go.
                          </p>
                        </div>
                      </div>
                      <a
                        href={"https://www.google.com/maps/search/?api=1&query=" + locationQuery}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-primary px-4 text-[12px] font-semibold text-primary-foreground hover:opacity-90"
                      >
                        Open map
                      </a>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
          {listing.retailProduct && <RetailProductOptions listing={listing} />}
          {listing.retailComparison && <MerchandisePriceComparison listing={listing} />}
        </div>

        <aside className="min-w-0 space-y-5 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-2 lg:row-span-3">
          <section
            aria-label="Listing price"
            className="floating-card border-foreground/20 px-5 py-5"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Seller price
            </p>
            <GeneralListingPrice listing={listing} />
          </section>
          {listing.externalMerchandise ? (
            <MerchandiseRetailerCard listing={listing} />
          ) : (
            <SellerCard listing={listing} />
          )}
          <RescueCard listing={listing} />
          {/* Vinted/Whatnot imports: the seller card's Message seller button
              already links to the original listing, so no second card. */}
          {listing.originalListing || listing.externalMerchandise ? null : (
            <ListingActions
              listing={listing}
              showPaymentCalculator={false}
              showPriceHeader={false}
            />
          )}
          <PageStatsCard listing={listing} />
          <TrustSafetyCard listing={listing} />
        </aside>
      </div>
      {listing.externalPet ? (
        <p className="mt-12 border-t border-border/70 py-5 text-center text-[11px] text-muted-foreground">
          Pet data from RescueGroups.org.
        </p>
      ) : null}
      {listing.externalMerchandise ? (
        <p className="mt-12 border-t border-border/70 py-5 text-center text-[11px] text-muted-foreground">
          Product information supplied by Guns.com through AvantLink. Bluebird may earn a commission
          from purchases made through affiliate links.
        </p>
      ) : null}
    </DetailPage>
  );
}

function GeneralListingPrice({ listing }: { listing: ClassifiedDetail }) {
  const savings = retailSavings(listing);
  return (
    <>
      <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-2">
        <p className="numeric text-[30px] font-bold leading-none text-primary sm:text-[34px]">
          {dealerContactPriceLabel(listing) ??
            adoptionPriceLabel(listing) ??
            formatClassifiedPrice(listing.priceCents, { wholeDollars: true })}
        </p>
        {savings ? (
          <>
            <s className="numeric text-lg text-destructive">
              <span className="sr-only">Retail price </span>
              {formatClassifiedPrice(savings.retailCents, { wholeDollars: true })}
            </s>
            <span className="inline-flex items-center rounded-full bg-primary/12 px-2.5 py-1 text-xs font-bold text-primary">
              Save {formatClassifiedPrice(savings.savedCents, { wholeDollars: true })} (
              {savings.percent}% off)
            </span>
          </>
        ) : null}
      </div>
    </>
  );
}

function MerchandiseRetailerCard({ listing }: { listing: ClassifiedDetail }) {
  const { onContact: trackSellerContact } = useListingDetailRuntime();
  if (!listing.externalMerchandise) return null;
  const button =
    "inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border text-[12px] font-medium text-primary hover:border-primary hover:bg-primary/5";
  return (
    <section className="soft-card p-5 sm:p-6" aria-label="Listed by Guns.com">
      <ListingSellerIdentity
        name={gunsComProfile.name}
        imageUrl={gunsComProfile.logoUrl}
        title={
          <Link
            to="/retailers/$slug"
            params={{ slug: gunsComProfile.slug }}
            search={{ page: 1 }}
            className="hover:underline"
          >
            {gunsComProfile.name}
          </Link>
        }
      />
      <SinceAndStrength
        seller={listing.seller}
        checks={[
          Boolean(gunsComProfile.logoUrl),
          Boolean(gunsComProfile.phone),
          Boolean(gunsComProfile.website),
          Boolean(listing.externalMerchandise?.sku),
          Boolean(listing.externalMerchandise?.brand),
        ]}
      />
      <p className="mt-3 text-[12px] text-muted-foreground">{gunsComProfile.phone}</p>
      <Link
        to="/retailers/$slug"
        params={{ slug: gunsComProfile.slug }}
        search={listing.retailProduct ? { catalog: "everyday" } : {}}
        className="mt-3 inline-block text-[13px] font-semibold text-primary hover:underline"
      >
        {listing.retailProduct
          ? "Browse retailer apparel and gear"
          : "View seller profile and listings"}
      </Link>
      <div className="mt-4 grid grid-cols-3 gap-2" aria-label="Seller contact options">
        <a
          href={gunsComProfile.phoneHref}
          className={button}
          onClick={() => trackSellerContact("call", listing)}
        >
          <Phone size={15} />
          Call
        </a>
        <a
          href={gunsComProfile.contactUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`${button} border-primary bg-primary text-primary-foreground hover:bg-primary/90`}
          onClick={() => trackSellerContact("apply_external", listing)}
        >
          <ChatCircle size={15} />
          Contact <ArrowSquareOut size={12} />
        </a>
        <a
          href={gunsComProfile.website}
          target="_blank"
          rel="noopener noreferrer"
          className={button}
        >
          <Globe size={15} />
          Website
        </a>
      </div>
    </section>
  );
}

function MerchandiseDetails({ listing }: { listing: ClassifiedDetail }) {
  const offer = listing.externalMerchandise;
  if (!offer) return null;
  const rows = [
    ["SKU", offer.sku],
    ["Brand", offer.brand],
    ["Department", offer.department],
    ["Category", offer.category],
    ["Product group", offer.subcategory],
    ["Options", offer.variants],
  ].filter(([, value]) => value);
  return (
    <dl className="mt-6 divide-y divide-border/70 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-1 py-3 sm:grid-cols-[130px_1fr]">
          <dt className="font-medium">{label}</dt>
          <dd className="whitespace-pre-line text-muted-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RetailProductOptions({ listing }: { listing: ClassifiedDetail }) {
  const product = listing.retailProduct;
  if (!product) return null;
  return (
    <section id="retailer-options" className="soft-card scroll-mt-24 p-5 sm:p-7">
      <h2 className="text-[21px] font-bold">
        {product.offers.length > 1 ? "Retailer options" : "Before you order"}
      </h2>
      {product.advice && <p className="mt-2 text-sm text-muted-foreground">{product.advice}</p>}
      {product.offers.length > 1 && (
        <ul aria-label="Retailer options" className="mt-4 divide-y divide-border">
          {product.offers.map((offer) => (
            <li
              key={offer.id}
              data-offer-id={offer.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm"
            >
              <div>
                {offer.id === listing.id ? (
                  <p className="font-semibold" aria-current="true">
                    {offer.variants || `SKU ${offer.sku}`}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">Selected</span>
                  </p>
                ) : (
                  <a className="font-semibold text-primary hover:underline" href={offer.path}>
                    {offer.variants || `SKU ${offer.sku}`}
                  </a>
                )}
                {offer.variants && <p className="text-muted-foreground">SKU {offer.sku}</p>}
              </div>
              <div className="flex items-center gap-4">
                <span className="numeric font-semibold">
                  {formatClassifiedPrice(offer.priceCents)}
                </span>
                <a
                  href={offer.buyUrl}
                  target="_blank"
                  rel="sponsored nofollow noopener noreferrer"
                  aria-label={`View retailer option ${offer.sku}`}
                  className="font-semibold text-primary hover:underline"
                >
                  View option
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
      {product.alternatives.length > 0 && (
        <>
          <h3 className="mt-5 font-semibold">Similar retailer products</h3>
          <ul className="mt-2 divide-y divide-border">
            {product.alternatives.map((item) => (
              <li key={item.path} className="flex justify-between gap-4 py-2 text-sm">
                <a href={item.path} className="font-medium text-primary hover:underline">
                  {item.title}
                </a>
                <span className="numeric shrink-0 font-semibold">
                  {formatClassifiedPrice(item.priceCents)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function MerchandisePriceComparison({ listing }: { listing: ClassifiedDetail }) {
  const comparison = listing.retailComparison;
  if (!comparison) return null;
  return (
    <section className="soft-card p-5 sm:p-7">
      <h2 className="text-[21px] font-bold">Compare with Idaho {comparison.kind}</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        This retailer lists the item for {formatClassifiedPrice(listing.priceCents)}. Compare other{" "}
        {comparison.kind} listed by Bluebird sellers. Brand, condition and pickup or shipping
        options may vary.
      </p>
      <ul className="mt-4 divide-y divide-border">
        {comparison.alternatives.map((item) => (
          <li key={item.id} className="flex items-start justify-between gap-4 py-3 text-sm">
            <div>
              <a className="font-semibold text-primary hover:underline" href={item.path}>
                {item.title}
              </a>
              <p className="text-muted-foreground">{item.city}, Idaho</p>
            </div>
            <span className="numeric shrink-0 font-semibold">
              {formatClassifiedPrice(item.priceCents)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The rescue caring for a RescueGroups pet: name, town and how to reach them. */
function RescueCard({ listing }: { listing: ClassifiedDetail }) {
  const rescue = listing.externalPet;
  if (!rescue) return null;
  const name = rescue.orgName ?? "Animal rescue";
  const linkClass =
    "inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border text-[12px] font-medium hover:border-primary hover:bg-primary/5 hover:text-primary";
  return (
    <section className="soft-card p-5 sm:p-6">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        Listed by
      </p>
      <div className="mt-3 flex items-center gap-3">
        <EmployerTile name={name} />
        <div className="min-w-0">
          <p className="text-[15px] font-bold">{name}</p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {placeLabel(listing.city, listing.state)}
          </p>
        </div>
      </div>
      <SinceAndStrength
        seller={listing.seller}
        checks={[
          Boolean(rescue.orgName),
          Boolean(rescue.orgPhone),
          Boolean(rescue.orgEmail),
          Boolean(listing.city),
          Boolean(listing.description),
        ]}
      />
      {rescue.orgPhone || rescue.orgEmail ? (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {rescue.orgPhone ? (
            <a href={`tel:${rescue.orgPhone.replace(/[^\d+]/g, "")}`} className={linkClass}>
              <Phone size={15} aria-hidden="true" /> Call
            </a>
          ) : null}
          {rescue.orgEmail ? (
            <a href={`mailto:${rescue.orgEmail}`} className={linkClass}>
              <EnvelopeSimple size={15} aria-hidden="true" /> Email
            </a>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function PetDetails({ pet }: { pet: NonNullable<ClassifiedDetail["pet"]> }) {
  const details = [
    ["Listing type", petPlacementLabels[pet.placementType] ?? pet.placementType],
    ["Animal", pet.species],
    ["Breed", pet.breed],
    ["Name", pet.name],
    ["Age", pet.age],
    ["Sex", pet.sex],
    ["Offered by", pet.offeredBy],
    ["Living arrangement", pet.indoorOutdoor],
    ["Hypoallergenic", pet.hypoallergenic],
    ["Vaccinated", pet.vaccinated],
    ["Spayed / neutered", pet.spayedNeutered],
    ["Microchipped", pet.microchipped],
    ["Records available", pet.recordsAvailable],
    ["Good with kids", pet.goodWithKids],
    ["Good with dogs", pet.goodWithDogs],
    ["Good with cats", pet.goodWithCats],
  ].filter(([, value]) => Boolean(value));

  return (
    <section className="mt-7 rounded-2xl border border-border/70 bg-secondary/35 p-4 sm:p-5">
      <h3 className="text-[16px] font-bold">Pet details</h3>
      <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {details.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 text-[12.5px]">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-semibold text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
      {pet.specialNeeds || pet.breedingTerms ? (
        <div className="mt-4 border-t border-border/70 pt-4 text-[12.5px] leading-6">
          {pet.specialNeeds ? (
            <p>
              <span className="font-semibold">Special needs: </span>
              {pet.specialNeeds}
            </p>
          ) : null}
          {pet.breedingTerms ? (
            <p className={pet.specialNeeds ? "mt-2" : ""}>
              <span className="font-semibold">Breeding terms: </span>
              {pet.breedingTerms}
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="mt-4 border-t border-border/70 pt-4 text-[12px] leading-5 text-muted-foreground">
        Meet in person, verify records, and avoid deposits, wire transfers, or gift cards before you
        have confirmed the pet and seller.
      </p>
    </section>
  );
}

/** Listing attribution at the end of a partner home page. */
function ExternalHomeCredit({ listing }: { listing: ClassifiedDetail }) {
  const listedBy = listing.externalHome?.listedBy;
  return (
    <footer className="mt-12 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-border/70 py-5 text-center text-[11px] text-muted-foreground">
      {listedBy?.brokerName ? (
        <span>
          Listing courtesy of {listedBy.brokerName}
          {listedBy.mlsName ? ` · ${listedBy.mlsName}` : ""}.
        </span>
      ) : null}
      <span>
        Information is deemed reliable but not guaranteed. Verify details with the listing agent.
      </span>
      {listing.externalHome?.sourceUrl ? (
        <a
          href={listing.externalHome.sourceUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="font-semibold text-primary hover:underline"
        >
          View original listing
        </a>
      ) : null}
    </footer>
  );
}
export function ListingDetailView({
  listing,
  runtime,
  handleShare,
}: {
  listing: ClassifiedDetail;
  runtime: ListingDetailRuntime;
  handleShare: () => Promise<void>;
}) {
  return (
    <ListingDetailRuntimeProvider value={runtime}>
      {runtime.listingAlertHref &&
        !listing.ended &&
        !listing.isMock &&
        !listing.externalMerchandise &&
        listing.categorySlug !== "jobs" &&
        listing.currency === "USD" && (
          <nav
            className="mx-auto flex max-w-[1360px] flex-wrap gap-2 px-4 pt-2 sm:px-7 lg:px-10"
            aria-label="Listing alerts"
          >
            {listing.priceCents > 0 && (
              <a
                className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-semibold text-primary"
                href={runtime.listingAlertHref(listing.id, "price")}
              >
                Watch price
              </a>
            )}
            <a
              className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-semibold text-primary"
              href={runtime.listingAlertHref(listing.id, "reminder")}
            >
              Remind me
            </a>
          </nav>
        )}
      <ListingDetailContent key={listing.id} listing={listing} handleShare={handleShare} />
    </ListingDetailRuntimeProvider>
  );
}

export function listingDetailTitle(listing: ClassifiedDetail) {
  const vehicle = listing.vehicle;
  const pageMake = listing.categorySlug === "cars-trucks" ? canonicalMake(vehicle?.make) : null;
  const pageModel = pageMake ? canonicalModel(pageMake, vehicle?.model) : null;
  return vehicle
    ? vehicleHeadline({
        ...vehicle,
        make: pageMake ?? vehicle.make,
        model: pageModel ?? vehicle.model,
      }) || listing.title
    : listing.title;
}

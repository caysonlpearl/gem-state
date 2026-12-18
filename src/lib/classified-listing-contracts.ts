import {
  normalizeRvSpecs,
  rvHasOdometer,
  rvMakeName,
  rvSpecNumber,
  rvSpecs,
  rvType,
} from "../config/recreational-vehicles.ts";
import {
  isPowersportsCategory,
  powersportsTypeOptions,
  powersportsTypesForCategory,
  powersportsTransmissions,
  powersportsDriveTypes,
  powersportsMake,
  powersportsModelAndTrim,
  normalizePowersportsType,
} from "@/config/powersports";
import { z } from "zod";

import { classifiedCategories, vehicleModelsByMake, vehicleOptions } from "@/config/classifieds";
import { petOfferedBy, petPlacementTypes, petSexes } from "@/config/pets";
import { fieldsForClassifiedItem } from "@/config/classified-item-fields";
import { findIdahoPlace } from "@/config/idaho-places";

type NonEmpty = [string, ...string[]];
const categorySlugs = classifiedCategories.map((category) => category.slug) as NonEmpty;
const bodyStyles = [...vehicleOptions.bodyStyles, ...powersportsTypeOptions] as NonEmpty;
const transmissions = [
  ...new Set([...vehicleOptions.transmissions, ...powersportsTransmissions]),
] as NonEmpty;
const drivetrains = [
  ...new Set([...vehicleOptions.drivetrains, ...powersportsDriveTypes]),
] as NonEmpty;
const fuelTypes = [...vehicleOptions.fuelTypes] as NonEmpty;
const titleStatuses = [...vehicleOptions.titleStatuses] as NonEmpty;
const petPlacements = petPlacementTypes.map(([value]) => value) as NonEmpty;
const petOfferedByValues = [...petOfferedBy] as NonEmpty;
const petSexValues = [...petSexes] as NonEmpty;

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export const classifiedListingSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().min(20).max(5000),
    category: z.enum(categorySlugs),
    condition: z.enum([
      "new_with_tags",
      "new_without_tags",
      "used_excellent",
      "used_good",
      "not_applicable",
    ]),
    priceCents: z.number().int().min(0).max(1_000_000_000),
    state: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/),
    region: z.string().trim().min(2).max(80),
    city: z.string().trim().min(2).max(80),
    postalCode: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .regex(/^\d{5}$/)
        .optional(),
    ),
    fulfillmentMode: z.enum(["local_pickup", "shipping", "both"]),
    sellerNote: z.string().trim().max(500).optional(),
    itemDetails: z.record(z.string(), z.string().trim().max(200)).optional(),
    vehicle: z
      .object({
        make: z.string().trim().min(1).max(80),
        model: z.string().trim().min(1).max(80),
        year: z.number().int().min(1900).max(2100),
        trim: z.string().trim().max(80).optional(),
        mileage: z.number().int().min(0).max(2_000_000).optional(),
        bodyStyle: z.preprocess(emptyToUndefined, z.enum(bodyStyles).optional()),
        transmission: z.preprocess(emptyToUndefined, z.enum(transmissions).optional()),
        drivetrain: z.preprocess(emptyToUndefined, z.enum(drivetrains).optional()),
        fuelType: z.preprocess(emptyToUndefined, z.enum(fuelTypes).optional()),
        exteriorColor: z.string().trim().max(50).optional(),
        titleStatus: z.preprocess(emptyToUndefined, z.enum(titleStatuses).optional()),
        vin: z.preprocess(
          emptyToUndefined,
          z
            .string()
            .trim()
            .toUpperCase()
            .regex(/^[A-HJ-NPR-Z0-9]{17}$/)
            .optional(),
        ),
      })
      .optional(),
    home: z
      .object({
        mode: z.enum(["rent", "buy", "build"]),
        propertyType: z.string().trim().min(1).max(80),
        bedrooms: z.number().min(0).max(20).optional(),
        bathrooms: z.number().min(0).max(20).optional(),
        squareFeet: z.number().int().min(0).max(50_000).optional(),
        yearBuilt: z.number().int().min(1800).max(2100).optional(),
        acreage: z.string().trim().max(40).optional(),
        heating: z.string().trim().max(80).optional(),
        cooling: z.string().trim().max(80).optional(),
        garageParking: z.string().trim().max(120).optional(),
        yard: z.string().trim().max(120).optional(),
        appliancesIncluded: z.string().trim().max(200).optional(),
        floorCoverings: z.string().trim().max(120).optional(),
        basementType: z.string().trim().max(80).optional(),
        exteriorMaterial: z.string().trim().max(120).optional(),
        specialFeatures: z.string().trim().max(200).optional(),
        hoaFees: z.string().trim().max(40).optional(),
        schoolDistrict: z.string().trim().max(120).optional(),
        leaseLength: z.string().trim().max(60).optional(),
        available: z.string().trim().max(60).optional(),
        pets: z.string().trim().max(120).optional(),
        smoking: z.string().trim().max(60).optional(),
        openHouse: z.string().trim().max(120).optional(),
      })
      .optional(),
    job: z
      .object({
        category: z.string().trim().min(1).max(80),
        employerName: z.string().trim().min(1).max(120),
        employerAddress: z.string().trim().max(200).optional(),
        payType: z.enum(["Hourly", "Salary", "Commission", "Contract"]),
        payMin: z.number().min(0).max(10_000_000),
        payMax: z.number().min(0).max(10_000_000),
        employmentType: z.enum(["Full-time", "Part-time", "Seasonal", "Contract", "Temporary"]),
        experienceRequired: z.string().trim().max(80).optional(),
        educationLevel: z.string().trim().max(80).optional(),
        responsibilities: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
        qualifications: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
        applicationMethod: z.enum(["gemlist", "external"]).default("gemlist"),
        applicationExternalContact: z.string().trim().max(300).optional(),
      })
      .optional(),
    service: z
      .object({
        subcategory: z.string().trim().min(1).max(80),
        pricingType: z.enum(["quote", "flat", "visit", "hour"]),
        priceMaxCents: z.number().int().min(0).max(100_000_000).optional(),
        serviceArea: z.string().trim().min(1).max(200),
        availability: z.string().trim().max(120).optional(),
        businessAddress: z.string().trim().max(200).optional(),
        licenseNumber: z.string().trim().max(60).optional(),
        licenseLookupUrl: z.string().trim().url().max(300).optional(),
        offerings: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
      })
      .optional(),
    pet: z
      .object({
        subcategory: z.string().trim().min(1).max(80),
        species: z.string().trim().min(1).max(40),
        breed: z.string().trim().max(100).optional(),
        name: z.string().trim().max(80).optional(),
        age: z.string().trim().max(60).optional(),
        sex: z.enum(petSexValues),
        placementType: z.enum(petPlacements),
        offeredBy: z.enum(petOfferedByValues),
        hypoallergenic: z.string().trim().max(20),
        vaccinated: z.string().trim().max(20),
        spayedNeutered: z.string().trim().max(20),
        microchipped: z.string().trim().max(20),
        recordsAvailable: z.string().trim().max(20),
        goodWithKids: z.string().trim().max(20),
        goodWithDogs: z.string().trim().max(20),
        goodWithCats: z.string().trim().max(20),
        indoorOutdoor: z.string().trim().max(30),
        specialNeeds: z.string().trim().max(1000).optional(),
        breedingTerms: z.string().trim().max(1000).optional(),
      })
      .optional(),
  })
  .superRefine((listing, context) => {
    if (listing.state === "ID" && !findIdahoPlace(listing.city)) {
      context.addIssue({
        code: "custom",
        path: ["city"],
        message: "Choose your city from the list of Idaho cities and towns.",
      });
    }
    if (listing.priceCents > 0 && listing.priceCents < 100) {
      context.addIssue({
        code: "custom",
        path: ["priceCents"],
        message: "Enter $0 for free or a price of at least $1.",
      });
    }
    const automotive = classifiedCategories.some(
      (category) => category.slug === listing.category && category.group === "motors",
    );
    if (automotive && !listing.vehicle) {
      context.addIssue({
        code: "custom",
        path: ["vehicle"],
        message: "Vehicle details are required for motor listings.",
      });
    }
    if (listing.vehicle) {
      const vehicle = listing.vehicle;
      if (isPowersportsCategory(listing.category)) {
        const type = normalizePowersportsType(listing.itemDetails?.itemType ?? "");
        if (!type || !powersportsTypesForCategory(listing.category).includes(type))
          context.addIssue({
            code: "custom",
            path: ["itemDetails", "itemType"],
            message: "Choose a vehicle type in this category.",
          });
        for (const [key, max, integer] of [
          ["engineCc", 20_000, false],
          ["engineHours", 100_000, false],
          ["seats", 30, true],
        ] as const) {
          const raw = listing.itemDetails?.[key];
          const value = Number(raw);
          if (
            raw &&
            (!/^\d{1,6}(?:\.\d{1,2})?$/.test(raw) ||
              value < 0 ||
              value > max ||
              (integer && (!Number.isInteger(value) || value < 1)))
          )
            context.addIssue({
              code: "custom",
              path: ["itemDetails", key],
              message: "Enter a valid number.",
            });
        }
      } else if (listing.category === "rvs-campers") {
        for (const spec of rvSpecs) {
          const raw = listing.itemDetails?.[spec.key];
          if (raw?.trim() && rvSpecNumber(raw, spec) == null)
            context.addIssue({
              code: "custom",
              path: ["itemDetails", spec.key],
              message: `Enter a valid ${spec.label.toLowerCase()}.`,
            });
        }
      } else if (listing.category !== "boats") {
        for (const key of [
          "mileage",
          "bodyStyle",
          "transmission",
          "drivetrain",
          "fuelType",
          "titleStatus",
        ] as const) {
          if (vehicle[key] == null)
            context.addIssue({
              code: "custom",
              path: ["vehicle", key],
              message: "This vehicle detail is required.",
            });
        }
        if (
          vehicle.bodyStyle &&
          !(vehicleOptions.bodyStyles as readonly string[]).includes(vehicle.bodyStyle)
        )
          context.addIssue({
            code: "custom",
            path: ["vehicle", "bodyStyle"],
            message: "Choose an automotive body style.",
          });
      }
    }
    if (listing.category === "other-real-estate" && !listing.home) {
      context.addIssue({
        code: "custom",
        path: ["home"],
        message: "Home details are required for real estate listings.",
      });
    }
    if (listing.category === "jobs" && !listing.job) {
      context.addIssue({
        code: "custom",
        path: ["job"],
        message: "Job details are required for job listings.",
      });
    }
    if (listing.category === "services" && !listing.service) {
      context.addIssue({
        code: "custom",
        path: ["service"],
        message: "Service details are required for service listings.",
      });
    }
    if (listing.category === "pets" && !listing.pet) {
      context.addIssue({
        code: "custom",
        path: ["pet"],
        message: "Pet details are required for pet listings.",
      });
    }
    if (listing.job && listing.job.payMax < listing.job.payMin) {
      context.addIssue({
        code: "custom",
        path: ["job", "payMax"],
        message: "Maximum compensation must be at least the minimum.",
      });
    }
    if (
      listing.service?.priceMaxCents != null &&
      listing.service.priceMaxCents < listing.priceCents
    ) {
      context.addIssue({
        code: "custom",
        path: ["service", "priceMaxCents"],
        message: "Typical maximum price must be at least the starting price.",
      });
    }
    if (
      listing.category !== "other-real-estate" &&
      listing.category !== "jobs" &&
      listing.category !== "services" &&
      listing.category !== "pets" &&
      !listing.vehicle
    ) {
      const requiredFields = fieldsForClassifiedItem(listing.category).filter(
        (field) => field.required,
      );
      for (const field of requiredFields) {
        if (!listing.itemDetails?.[field.key]?.trim()) {
          context.addIssue({
            code: "custom",
            path: ["itemDetails", field.key],
            message: `${field.label} is required for this category.`,
          });
        }
      }
      if (listing.category === "firearms") {
        const listingType = listing.itemDetails?.listingType;
        const conditionalField = listingType === "Accessory" ? "accessoryType" : "firearmType";
        if (!listing.itemDetails?.[conditionalField]?.trim()) {
          context.addIssue({
            code: "custom",
            path: ["itemDetails", conditionalField],
            message:
              listingType === "Accessory"
                ? "Accessory type is required for this category."
                : "Firearm type is required for this category.",
          });
        }
      }
    }
  })
  // Idaho listings use the listed spelling of their city and that city's
  // region, so city pages, region pages and distance search all find them.
  .transform((listing) => {
    const place = listing.state === "ID" ? findIdahoPlace(listing.city) : undefined;
    const located = place ? { ...listing, city: place[0], region: place[1] } : listing;
    // Makes and models typed in any case are saved with the catalog's
    // spelling, so "toyota tacoma" lands on the Toyota Tacoma page.
    if (!located.vehicle) return located;
    if (isPowersportsCategory(located.category)) {
      const type = normalizePowersportsType(located.itemDetails?.itemType ?? "");
      if (!type) return located;
      const make = powersportsMake(located.vehicle.make);
      const { model, trim } = powersportsModelAndTrim(
        make,
        type,
        located.vehicle.model,
        located.vehicle.trim ?? "",
      );
      return {
        ...located,
        itemDetails: { ...located.itemDetails, itemType: type },
        vehicle: { ...located.vehicle, make, model, trim: trim || undefined, bodyStyle: type },
      };
    }
    if (located.category === "rvs-campers") {
      const type = rvType(located.itemDetails?.itemType);
      const motorized = !type || rvHasOdometer(type);
      return {
        ...located,
        itemDetails: {
          ...located.itemDetails,
          ...normalizeRvSpecs(located.itemDetails),
          ...(type ? { itemType: type } : {}),
        },
        vehicle: {
          ...located.vehicle,
          make: rvMakeName(located.vehicle.make),
          ...(motorized
            ? {}
            : {
                mileage: undefined,
                transmission: undefined,
                drivetrain: undefined,
                fuelType: undefined,
              }),
        },
      };
    }
    if (located.category === "boats") return located;
    const key = (value: string) => value.trim().toLowerCase();
    const make = vehicleOptions.makes.find((name) => key(name) === key(located.vehicle!.make));
    const model = make
      ? (vehicleModelsByMake[make] ?? []).find((name) => key(name) === key(located.vehicle!.model))
      : undefined;
    return {
      ...located,
      vehicle: {
        ...located.vehicle,
        ...(make ? { make } : {}),
        ...(model ? { model } : {}),
      },
    };
  });

export type ClassifiedListingInput = z.infer<typeof classifiedListingSchema>;

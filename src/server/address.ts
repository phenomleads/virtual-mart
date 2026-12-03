// Server-only delivery address validation and closest curated hub lookup (uses AREA_CENTRES on the server; 0 client bundle bytes).
import { normalizeAreaCode } from "../shared/area-code";
import { lookupArea } from "../shared/area-lookup";
import { distanceKm } from "../shared/geo";
import {
  areasForCity,
  CURATED_AREA_REFUSAL,
  isCityId,
  MAX_DELIVERY_DISTANCE_KM,
  normalizeStreetAddress,
  type CityId,
  type DeliveryAddress,
  type HubOption,
} from "../shared/rooms";

export type AddressField = "city" | "street" | "postalCode" | "hubCode";

export type SuggestHubResult =
  | {
      ok: true;
      city: CityId;
      postalCode: string;
      lookupKey: string;
      closestHubCode: string;
      hubs: HubOption[];
    }
  | {
      ok: false;
      field: AddressField;
      message: string;
    };

export function suggestHubsForPostal(rawCity: string, rawPostal: string): SuggestHubResult {
  if (!isCityId(rawCity)) {
    return {
      ok: false,
      field: "city",
      message: "Choose Toronto (Ontario) or San Francisco (California). Virtual Mart is available only in these two regions.",
    };
  }
  const city = rawCity;
  const parsed = normalizeAreaCode(rawPostal);
  if (!parsed.ok) {
    return {
      ok: false,
      field: "postalCode",
      message:
        city === "toronto"
          ? "Enter a Toronto postal code (3 or 6 characters, like M5V or M5H 2M9)."
          : "Enter a San Francisco 5-digit ZIP code (like 94102 or 94110).",
    };
  }

  if (city === "toronto" && parsed.country !== "CA") {
    return {
      ok: false,
      field: "postalCode",
      message: "Toronto is selected. Enter a Toronto postal code like M5V or M5H 2M9, or switch Step 1 to San Francisco.",
    };
  }
  if (city === "san-francisco" && parsed.country !== "US") {
    return {
      ok: false,
      field: "postalCode",
      message: "San Francisco is selected. Enter a San Francisco ZIP code like 94102 or 94110, or switch Step 1 to Toronto.",
    };
  }

  const userCenter = lookupArea(parsed.lookupKey);
  if (!userCenter) {
    return {
      ok: false,
      field: "postalCode",
      message:
        city === "toronto"
          ? "Virtual Mart delivers only within Toronto (Ontario postal codes starting with M, like M5V or M5H 2M9)."
          : "Virtual Mart delivers only within San Francisco (California ZIP codes like 94102 or 94110).",
    };
  }

  const hubs: HubOption[] = areasForCity(city)
    .map((area) => {
      const hubCenter = lookupArea(area.code);
      const dist = hubCenter ? Math.round(distanceKm(userCenter, hubCenter) * 10) / 10 : 9999;
      return {
        code: area.code,
        name: area.name,
        neighborhood: area.neighborhood,
        distanceKm: dist,
      };
    })
    .toSorted((a, b) => a.distanceKm - b.distanceKm);

  const closest = hubs[0];
  if (!closest || closest.distanceKm > MAX_DELIVERY_DISTANCE_KM) {
    return {
      ok: false,
      field: "postalCode",
      message:
        city === "toronto"
          ? "That postal code is outside our Toronto delivery area. Enter a Toronto postal code starting with M (like M5V or M5H 2M9)."
          : "That ZIP code is outside our San Francisco delivery area. Enter a San Francisco ZIP code (like 94102 or 94110).",
    };
  }

  return {
    ok: true,
    city,
    postalCode: parsed.displayCode,
    lookupKey: parsed.lookupKey,
    closestHubCode: closest.code,
    hubs,
  };
}

export function validateDeliveryAddress(
  input: { city: string; street: string; postalCode: string; hubCode?: string | undefined },
  now: number,
): { ok: true; address: DeliveryAddress; hubs: HubOption[] } | { ok: false; field: AddressField; message: string } {
  if (!isCityId(input.city)) {
    return {
      ok: false,
      field: "city",
      message: "Choose Toronto (Ontario) or San Francisco (California). Virtual Mart is available only in these two regions.",
    };
  }
  const streetCheck = normalizeStreetAddress(input.street);
  if (!streetCheck.ok) {
    return { ok: false, field: "street", message: streetCheck.message };
  }
  const suggestion = suggestHubsForPostal(input.city, input.postalCode);
  if (!suggestion.ok) return suggestion;

  const requestedHub = input.hubCode?.trim().toUpperCase();
  const chosenHub = requestedHub
    ? suggestion.hubs.find((h) => h.code === requestedHub)
    : suggestion.hubs[0];
  if (!chosenHub) {
    return { ok: false, field: "hubCode", message: CURATED_AREA_REFUSAL };
  }

  return {
    ok: true,
    hubs: suggestion.hubs,
    address: {
      city: suggestion.city,
      street: streetCheck.street,
      postalCode: suggestion.postalCode,
      hubCode: chosenHub.code,
      hubName: chosenHub.name,
      distanceKm: chosenHub.distanceKm,
      savedAt: now,
    },
  };
}

// Looks up an Ontario FSA or California 5-digit ZCTA center point in the generated AREA_CENTRES table (Requirement 2).
import { AREA_CENTRES } from "./area-table";

export function lookupArea(lookupKey: string): { lat: number; lon: number } | null {
  const hit = AREA_CENTRES[lookupKey];
  return hit ? { lat: hit[0], lon: hit[1] } : null;
}

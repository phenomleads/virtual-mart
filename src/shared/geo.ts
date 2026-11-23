// Great-circle distance and destination point math on the mean Earth sphere (Requirement 8, Property 2).
const EARTH_KM = 6371;
const RAD = Math.PI / 180;

export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Point `km` away from `a` at bearing `bearingDeg` (0 = north, 90 = east, 180 = south, 270 = west). */
export function destinationPoint(
  a: { lat: number; lon: number },
  bearingDeg: number,
  km: number,
): { lat: number; lon: number } {
  const d = km / EARTH_KM;
  const brng = bearingDeg * RAD;
  const lat1 = a.lat * RAD;
  const lon1 = a.lon * RAD;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng));
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2),
    );
  return { lat: lat2 / RAD, lon: lon2 / RAD };
}

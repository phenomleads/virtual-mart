// Self-drawn 10 km SVG area map for a private room (Phase 3 F1, Requirement 8).
// Uses only declared tokens from tokens.css (--map-bg, --map-line, --map-pin, --d-text); no network requests.
import { useId } from "react";
import { destinationPoint } from "../../shared/geo";
import type { PrivateRoomArea } from "../../shared/rooms";

const KM_PER_DEG_LAT = (6371 * Math.PI) / 180;
const PX_PER_KM = 10; // 10 km = 100 px radius inside viewBox 0 0 240 240
const CENTER_X = 120;
const CENTER_Y = 120;

const CARDINALS = [
  { label: "N", bearing: 0, textDx: 0, textDy: -8 },
  { label: "E", bearing: 90, textDx: 10, textDy: 4 },
  { label: "S", bearing: 180, textDx: 0, textDy: 14 },
  { label: "W", bearing: 270, textDx: -10, textDy: 4 },
] as const;

export function RadiusMap({ area }: { area: PrivateRoomArea }) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const descId = `${uid}-desc`;
  const region = area.city === "san-francisco" ? "San Francisco, California" : "Toronto, Ontario";
  const center = { lat: area.lat, lon: area.lng };
  const kmPerDegLon = KM_PER_DEG_LAT * Math.cos((area.lat * Math.PI) / 180);

  const markers = CARDINALS.map((c) => {
    const pt = destinationPoint(center, c.bearing, 10);
    const dxKm = (pt.lon - center.lon) * kmPerDegLon;
    const dyKm = (pt.lat - center.lat) * KM_PER_DEG_LAT;
    return {
      ...c,
      x: Math.round((CENTER_X + dxKm * PX_PER_KM) * 100) / 100,
      y: Math.round((CENTER_Y - dyKm * PX_PER_KM) * 100) / 100,
    };
  });

  return (
    // Inline SVG needs role="img" so VoiceOver and NVDA read its <title> and <desc> as one graphic (Requirement 8.3).
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
    <svg className="radius-map" viewBox="0 0 240 240" role="img" aria-labelledby={titleId} aria-describedby={descId}>
      <title id={titleId}>Map of the area around {area.code}</title>
      <desc id={descId}>
        Center of {area.label}, {region}, with a 10 kilometer circle.
      </desc>
      <rect x="0" y="0" width="240" height="240" rx="12" fill="var(--map-bg)" />
      <line x1="20" y1="120" x2="220" y2="120" stroke="var(--map-line)" strokeWidth="1" strokeDasharray="3 3" />
      <line x1="120" y1="20" x2="120" y2="220" stroke="var(--map-line)" strokeWidth="1" strokeDasharray="3 3" />
      <circle
        cx={CENTER_X}
        cy={CENTER_Y}
        r={100}
        fill="none"
        stroke="var(--map-line)"
        strokeWidth="2.5"
      />
      {markers.map((m) => (
        <g key={m.label}>
          <circle cx={m.x} cy={m.y} r="4" fill="var(--map-line)" />
          <text
            x={m.x + m.textDx}
            y={m.y + m.textDy}
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            fill="var(--d-text)"
          >
            {m.label}
          </text>
        </g>
      ))}
      <circle cx={CENTER_X} cy={CENTER_Y} r="7" fill="var(--map-pin)" stroke="var(--map-bg)" strokeWidth="2" />
      <text
        x={CENTER_X}
        y={CENTER_Y - 12}
        textAnchor="middle"
        fontSize="11"
        fontWeight="700"
        fill="var(--d-text)"
      >
        {area.code}
      </text>
      {/* Scale bar: 0, 5 and 10 km (50 px = 5 km, 100 px = 10 km) */}
      <g transform="translate(18, 224)">
        <line x1="0" y1="0" x2="100" y2="0" stroke="var(--map-line)" strokeWidth="2" />
        <line x1="0" y1="-4" x2="0" y2="4" stroke="var(--map-line)" strokeWidth="2" />
        <line x1="50" y1="-4" x2="50" y2="4" stroke="var(--map-line)" strokeWidth="2" />
        <line x1="100" y1="-4" x2="100" y2="4" stroke="var(--map-line)" strokeWidth="2" />
        <text x="0" y="-6" fontSize="10" fontWeight="700" fill="var(--d-text)">
          0
        </text>
        <text x="50" y="-6" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--d-text)">
          5
        </text>
        <text x="100" y="-6" textAnchor="end" fontSize="10" fontWeight="700" fill="var(--d-text)">
          10 km
        </text>
      </g>
    </svg>
  );
}

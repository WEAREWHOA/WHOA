import { TOWN_WAYPOINT } from "@/lib/whoaTown";

/**
 * The corner town map.
 *
 * The same call /gta's radar makes, for the same reason: a real tile
 * map here would mean Leaflet, a network request per tile and a
 * second map library on a page nobody is navigating by. The shape is
 * Ocean Beach, with the water to the west the way the peninsula
 * actually sits and Newport picked out as the street the shop is on.
 *
 * Drawn as an overworld rather than a radar, in the same palette the
 * game at /whoakemon uses, so the two agree about what WHOA Town
 * looks like. Those variables live in globals.css; the fallbacks
 * here are the same values, so this renders correctly even if it is
 * ever lifted out on its own.
 */
export default function TownMap() {
  return (
    <div className="wt-map-wrap">
      <div className="wt-map">
        <svg
          viewBox="0 0 100 100"
          role="img"
          aria-label={`Map of ${TOWN_WAYPOINT.city}. ${TOWN_WAYPOINT.label}, ${TOWN_WAYPOINT.street}.`}
        >
          {/* Grass, then the ocean down the west side. */}
          <rect x="0" y="0" width="100" height="100" fill="var(--pk-grass, #a4dc78)" />
          <path d="M0 0 H26 Q22 50 28 100 H0 Z" fill="var(--pk-water, #5aa8d8)" />
          <path d="M0 0 H19 Q15 50 21 100 H0 Z" fill="var(--pk-water-2, #3d86b8)" />
          {/* Sand between the water and the first street. */}
          <path d="M26 0 Q22 50 28 100 L32 100 Q26 50 30 0 Z" fill="var(--pk-path, #e8d8a4)" />

          {/* The street grid, as dirt paths. */}
          <g stroke="var(--pk-path, #e8d8a4)" strokeWidth="7" strokeLinecap="square">
            <path d="M38 0 V100" />
            <path d="M58 0 V100" />
            <path d="M78 0 V100" />
            <path d="M30 26 H100" />
            <path d="M30 50 H100" />
            <path d="M30 74 H100" />
          </g>
          {/* Newport, the one the shop is on, wider. */}
          <path d="M28 50 H100" stroke="var(--pk-path, #e8d8a4)" strokeWidth="11" strokeLinecap="square" />

          {/* Trees in the blocks, so it reads as an overworld. */}
          <g fill="var(--pk-tree, #3f9a52)">
            {[
              [46, 14], [68, 16], [88, 12], [46, 38], [88, 36],
              [46, 62], [68, 64], [88, 88], [68, 88], [46, 88],
            ].map(([cx, cy]) => (
              <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4.6" />
            ))}
          </g>

          {/* The shop. A building, not a pin: roof, wall, door. */}
          <g>
            <rect x="62" y="38" width="17" height="7" fill="var(--pk-roof, #4fa899)" />
            <rect x="62" y="45" width="17" height="6" fill="var(--pk-wall, #d8a868)" />
            <rect x="68" y="46" width="5" height="5" fill="var(--pk-door, #8c4f22)" />
          </g>

          {/* You, a little way down Newport, facing it. */}
          <circle cx="42" cy="54" r="3.4" fill="#f4efe4" stroke="var(--pk-ink, #243018)" strokeWidth="1.6" />
        </svg>
      </div>
      <p className="wt-map-caption">
        {TOWN_WAYPOINT.label} &middot; {TOWN_WAYPOINT.street}
      </p>
    </div>
  );
}

import { GTA_WAYPOINT } from "@/lib/gta";

/**
 * The corner radar.
 *
 * Drawn rather than mapped. A real tile map here would mean Leaflet,
 * a network request per tile and a second map library on a page that
 * is a joke, to show a street plan nobody is navigating by. These are
 * Ocean Beach's actual streets in the right arrangement, which is all
 * the radar in that game ever is: a shape you recognise with a marker
 * on it.
 */
export default function Radar() {
  return (
    <div>
      <div className="gta-radar">
        <svg viewBox="0 0 100 100" role="img" aria-label={`Radar. ${GTA_WAYPOINT.label}, ${GTA_WAYPOINT.street}.`}>
          {/* Water to the west, the way the peninsula sits. */}
          <rect x="0" y="0" width="100" height="100" fill="#13212b" />
          <path d="M0 0 H26 Q22 50 28 100 H0 Z" fill="#17384a" />
          <path d="M0 0 H22 Q18 50 24 100 H0 Z" fill="#1b4c63" />

          {/* The blocks. */}
          <g stroke="#2d4150" strokeWidth="7" strokeLinecap="square">
            <path d="M34 0 V100" />
            <path d="M52 0 V100" />
            <path d="M70 0 V100" />
            <path d="M88 0 V100" />
            <path d="M0 24 H100" />
            <path d="M0 48 H100" />
            <path d="M0 72 H100" />
          </g>
          {/* Newport, the one the shop is on, picked out brighter. */}
          <path d="M0 48 H100" stroke="#49657a" strokeWidth="9" strokeLinecap="square" />

          {/* The waypoint. */}
          <g>
            <circle cx="52" cy="48" r="13" fill="rgba(232,38,143,0.22)" />
            <path d="M52 36 L60 48 L52 60 L44 48 Z" fill="#e8268f" stroke="#0d0d0e" strokeWidth="2" />
          </g>
          {/* You, a little way off, facing it. */}
          <path d="M34 72 L38 80 L34 78 L30 80 Z" fill="#71c247" stroke="#0d0d0e" strokeWidth="1.6" />
        </svg>
      </div>
      <p className="gta-radar-caption">
        {GTA_WAYPOINT.label} &middot; {GTA_WAYPOINT.street}
      </p>
    </div>
  );
}

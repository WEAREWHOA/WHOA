import Link from "next/link";

import { TOWN_PANELS } from "@/lib/whoaTown";

/**
 * The cover: eight signposts in an uneven grid.
 *
 * Same construction as the /gta cover, because that is the format
 * being reused. The differences are the ones that make it read as a
 * different game rather than a recolour: every panel is framed like
 * a route sign, with a hard inner keyline and a square corner notch,
 * and the photographs are pushed warm and bright instead of graded
 * down to a hard duotone.
 *
 * Every panel carries a 16-bit pixel-art scene from public/town/,
 * and that is the one thing that changed since: it used to be seven
 * photographs of the shop and one empty cell. See the SceneName note
 * in lib/whoaTown.ts for why they are raster and why they are tiny.
 *
 * These are plain <a> links rendered on the server. The homepage is
 * the most crawled page on the site and the thing a crawler most
 * needs from it is eight real hrefs, not a client component that
 * paints them in afterwards.
 */
export default function TownCover() {
  return (
    <nav className="wt-cover" aria-label="WHOA">
      {TOWN_PANELS.map((panel, i) => (
        <Link
          key={panel.href}
          href={panel.href}
          className="wt-panel"
          data-tone={panel.tone}
          style={{ gridArea: panel.area }}
        >
          {/* The entry number. Derived from position rather than
              stored in the data, so the run stays 001..008 with no
              gaps when a panel is swapped out, which is exactly what
              happens to the eighth one while the card is off. */}
          <span className="wt-panel-no" aria-hidden>
            No.{String(i + 1).padStart(3, "0")}
          </span>
          {/* Decorative: the panel's own title and kicker are the
              label, so a description here would be read out twice.
              A plain <img> rather than next/image, because the
              optimiser's whole job is resampling and resampling is
              the one thing that would destroy these. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="wt-panel-scene"
            src={`/town/${panel.scene}.png`}
            alt=""
            aria-hidden
            loading={i < 4 ? "eager" : "lazy"}
            decoding="async"
          />
          <span className="wt-panel-plate">
            <span className="wt-panel-title">{panel.title}</span>
            <span className="wt-panel-kicker">{panel.kicker}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}

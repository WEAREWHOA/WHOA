import type { Metadata } from "next";

import Mart from "@/components/home/Mart";
import TownCover from "@/components/home/TownCover";
import TownMap from "@/components/home/TownMap";
import { loadCatalogue } from "@/components/whoakemon/shopData";
import { TOWN_BRIEF, pickHouseStock } from "@/lib/whoaTown";

export const metadata: Metadata = {
  // Self-canonical, so the ?cfa=gpl / ?si=true tracking variants
  // Square Online sprayed around consolidate here instead of
  // competing as separate pages.
  alternates: { canonical: "/" },
  title: "WHOA",
  description:
    "The WHOA universe — shop the WHOADEGA, catch an event, join the crew, and meet the artists and musicians behind it all.",
};

/**
 * Prerendered, and nothing on it needs a request any more.
 *
 * It used to read the signed-in account's WHOA card balance for the
 * money readout next to the badge case. Both of those are gone, so
 * no cookie is read here, nothing opts the route into dynamic
 * rendering, and the busiest page on the site is served from the
 * edge. Five minutes is the window the shop already uses, and the
 * only thing that changes inside it is the counter's prices.
 */
export const revalidate = 300;

/**
 * WHOA TOWN, and the front page.
 *
 * A cover of eight linked panels, a map, and a counter you can buy
 * from, in the format /gta established.
 *
 * It is the site's template now rather than one page's costume: the
 * overworld palette and the chunky outlined furniture here are what
 * every other page is dressed in, which is why app/whoatown.css is
 * imported from globals.css rather than from this route.
 *
 * It is a NORMAL route, not an immersive one. That changed when the
 * navbar came back, and it is why the directory and the block of
 * prose that used to sit at the bottom are gone: both existed only
 * because SiteChrome drew nothing around this page, and keeping them
 * under a real footer would be the same links and the same sentence
 * twice. See components/SiteChrome.tsx.
 *
 * Nothing on the cover borrows a name, a logo, a typeface, a creature
 * or a character from any game. It is the shape of a thing everybody
 * can picture, filled with WHOA's own places.
 */
export default async function Home() {
  const full = await loadCatalogue();

  // The window, not the whole shop: WHOA's own pieces, twenty of
  // them. Narrowed here on the server rather than in the Mart, so
  // the browser is sent twenty products instead of the catalogue.
  // The department tabs are rebuilt from what survives, or a tab
  // would offer a shelf with nothing on it.
  const items = pickHouseStock(full.items);
  const categories = full.categories.filter((c) =>
    items.some((i) => i.categories.includes(c)),
  );
  const catalogue = { ...full, items, categories };

  return (
    <div className="wt">
      <header className="wt-wordmark">
        <h1>
          WHOA<span>kémon</span>
        </h1>
      </header>

      <TownCover />

      <div className="wt-hud">
        <TownMap />

        <div className="wt-brief">
          {TOWN_BRIEF.map((line, i) => (
            <p key={line}>
              {i === 0 ? <b>WHOA&nbsp;&nbsp;</b> : null}
              {line}
            </p>
          ))}
        </div>
      </div>

      <section className="wt-store">
        <div className="wt-store-head">
          <h2>WHOA SHOP</h2>
          <p>Welcome to the WHOAkémon experience</p>
        </div>

        <Mart catalogue={catalogue} />
      </section>
    </div>
  );
}

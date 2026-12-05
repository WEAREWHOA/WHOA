import type { Metadata } from "next";
import Link from "next/link";

import Rack from "@/components/rack/Rack";
import { loadRack } from "@/components/rack/rackData";
import { TOWN_DIRECTORY } from "@/lib/whoaTown";

const TICKER = "IT'S US, NEVER THEM · NEW DROPS · OCEAN BEACH · ONE OF ONE · ";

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
 * THE RAIL, and the front page.
 *
 * One rail, every garment on it, and taking one down is the whole
 * thing. See components/rack/Rack.tsx for why nothing unmounts.
 *
 * It picked up two things on the way to becoming "/" that it did not
 * need at /rack, and both are load-bearing rather than decoration.
 *
 * THE DIRECTORY. "/" is an immersive route, so SiteChrome renders no
 * navbar and no footer around it. A destination not linked from this
 * page is not reachable from the homepage at all, which is survivable
 * on a hidden experiment and not survivable on the front door.
 *
 * THE PROSE. This is the most crawled page on the site and a rail of
 * photographs says nothing to a crawler. The paragraph below is what
 * tells a search engine what WHOA is, and it is the reason this page
 * can be indexed where /gta and /whoa-town cannot.
 *
 * Cached rather than dynamic: it reads the catalogue for prices and
 * nothing about the person looking at it, so it prerenders and the
 * five minute window is the one the shop already uses.
 */
export const revalidate = 300;

export default async function Home() {
  const rack = await loadRack();

  return (
    <div className="rk">
      <header className="rk-top">
        <span className="rk-mark">WHOA</span>
        <nav className="rk-top-nav" aria-label="Main">
          <Link href="/shop">Shop</Link>
          <Link href="/events">Events</Link>
          <Link href="/whoadega">The shop</Link>
          <Link href="/cart">Cart</Link>
        </nav>
      </header>

      <Rack rack={rack} />

      <div className="rk-ticker" aria-hidden>
        <span className="rk-ticker-run">{TICKER.repeat(6)}</span>
      </div>

      <footer className="rk-foot">
        <nav className="rk-directory" aria-label="The rest of the site">
          {TOWN_DIRECTORY.map((link) => (
            <Link key={link.href} href={link.href}>
              {link.label}
            </Link>
          ))}
        </nav>

        <p>
          WHOA is a shop, a label and a crew in Ocean Beach, San Diego. Everything in it is
          made in small numbers and most of it is made once:{" "}
          <Link href="/shop">hand-painted jackets, one of one hats</Link>, records, prints
          and the people who make them. The shop is at{" "}
          <Link href="/whoadega">4847 Newport Avenue</Link>, the nights are{" "}
          <Link href="/events">free and listed here</Link>, and the roster is{" "}
          <Link href="/join">open</Link>.
        </p>

        <p className="rk-foot-fine">
          Everything on the rail is a real piece you can buy. The two games are at{" "}
          <Link href="/whoakemon">/whoakemon</Link> and{" "}
          <Link href="/gtagame">/gtagame</Link>, and the front pages this replaced are
          still running at <Link href="/whoa-town">/whoa-town</Link> and{" "}
          <Link href="/solar-system">/solar-system</Link>.
        </p>
      </footer>
    </div>
  );
}

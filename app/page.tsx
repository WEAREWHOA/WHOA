import type { Metadata } from "next";
import Link from "next/link";

import Mart from "@/components/home/Mart";
import TownCover from "@/components/home/TownCover";
import TownMap from "@/components/home/TownMap";
import TrainerCard from "@/components/home/TrainerCard";
import { loadCatalogue } from "@/components/whoakemon/shopData";
import { getSessionAmbassadorCode } from "@/lib/auth";
import { WHOA_CARD_IS_LIVE } from "@/lib/whoaCardLaunch";
import { TOWN_BRIEF, TOWN_DIRECTORY } from "@/lib/whoaTown";
import { walletForAccount } from "@/lib/wallet";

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
 * Static while the card is not on sale; dynamic by itself once it is.
 *
 * No `force-dynamic`, on purpose, and it is load-bearing rather than
 * a tidy-up. The only thing on this page that needs a request is the
 * money readout, which is the signed-in account's WHOA card balance.
 * While WHOA_CARD_IS_LIVE is false nothing here reads a cookie, so
 * the busiest page on the site prerenders and is served from the
 * edge. The day that flag flips, the session lookup below starts
 * happening, Next sees the cookie read and opts the route into
 * dynamic rendering on its own.
 *
 * So the one boolean really is the whole switch: putting
 * `force-dynamic` here instead would make every visit for the next
 * year pay for a feature nobody can use yet.
 */
export const revalidate = 300;

/**
 * WHOA TOWN, and the front page.
 *
 * A cover of linked panels, a map, a status readout and a counter you
 * can buy from, in the format /gta established.
 *
 * It is the site's template now rather than one page's costume: the
 * overworld palette and the chunky outlined furniture here are what
 * every other page is dressed in, which is why app/whoatown.css is
 * imported from globals.css rather than from this route.
 *
 * TWO THINGS IT CARRIES THAT A HIDDEN PAGE WOULD NOT NEED.
 *
 * THE DIRECTORY. "/" is an immersive route, so SiteChrome renders no
 * navbar and no footer around it. A destination not linked from this
 * page is not reachable from the homepage at all, which is survivable
 * on an experiment and not survivable on the front door.
 *
 * THE PROSE. This is the most crawled page on the site and a cover of
 * photographs says nothing to a crawler. The paragraph at the bottom
 * is what tells a search engine what WHOA is, and it is the reason
 * this page can be indexed where /gta cannot.
 *
 * Nothing on the cover borrows a name, a logo, a typeface, a creature
 * or a character from any game. It is the shape of a thing everybody
 * can picture, filled with WHOA's own places.
 */
export default async function Home() {
  // Not even the session is read while the card is off, which is what
  // keeps this page static. See the note on revalidate above.
  const code = WHOA_CARD_IS_LIVE ? await getSessionAmbassadorCode() : null;

  const [catalogue, wallet] = await Promise.all([
    loadCatalogue(),
    code
      ? walletForAccount(code).catch((err) => {
          console.error("Couldn't read the wallet for the homepage:", err);
          return null;
        })
      : Promise.resolve(null),
  ]);

  return (
    <div className="wt">
      <header className="wt-wordmark">
        <h1>
          WHOA<span>kémon</span>
        </h1>
        <p>A shop in Ocean Beach, and everything around it</p>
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

        <TrainerCard
          balanceCents={wallet?.balanceCents ?? 0}
          signedIn={Boolean(wallet)}
          showMoney={WHOA_CARD_IS_LIVE}
        />
      </div>

      <section className="wt-store">
        <div className="wt-store-head">
          <h2>WHOA SHOP</h2>
          <p>Welcome. How may I help you?</p>
        </div>

        <Mart catalogue={catalogue} />
      </section>

      <footer className="wt-foot">
        <nav className="wt-directory" aria-label="The rest of the site">
          {TOWN_DIRECTORY.map((link) => (
            <Link key={link.href} href={link.href}>
              {link.label}
            </Link>
          ))}
        </nav>

        <p>
          WHOA is a shop, a label and a crew in Ocean Beach, San Diego. Everything in it is
          made in small numbers and most of it is made once:{" "}
          <Link href="/shop">hand-painted jackets, one of one hats</Link>, records,
          prints and the people who make them. The shop is at{" "}
          <Link href="/whoadega">4847 Newport Avenue</Link>, the nights are{" "}
          <Link href="/events">free and listed here</Link>, and the roster is{" "}
          <Link href="/join">open</Link>.
        </p>

        <p className="wt-foot-fine">
          The front of this page is a joke about a handheld RPG. No name, logo, typeface,
          creature or character from any game is used in it. The game itself is at{" "}
          <Link href="/whoakemon">/whoakemon</Link>, the other one is at{" "}
          <Link href="/gtagame">/gtagame</Link>, and the rail of featured pieces is at the
          top of <Link href="/shop">the shop</Link>.
        </p>
      </footer>
    </div>
  );
}

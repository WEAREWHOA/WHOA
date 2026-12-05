import type { Metadata } from "next";
import Link from "next/link";

import Mart from "@/components/home/Mart";
import TownCover from "@/components/home/TownCover";
import TownMap from "@/components/home/TownMap";
import TrainerCard from "@/components/home/TrainerCard";
import { loadCatalogue } from "@/components/whoakemon/shopData";
import { getSessionAmbassadorCode } from "@/lib/auth";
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
 * Dynamic, because the money readout is the signed-in account's own
 * WHOA card balance and reading the session means reading cookies.
 *
 * This is a change from the previous homepage, which was static on a
 * five minute revalidate, and it is worth being clear about what it
 * costs: every visit now does a session lookup. The catalogue
 * underneath is still served from its own cache, so that is a cookie
 * read and not a round trip to Square. It is the same trade /gta
 * makes, and the balance being real is the only reason the readout
 * is there at all.
 */
export const dynamic = "force-dynamic";

/**
 * WHOA TOWN.
 *
 * The homepage, in the format of /gta: a cover of linked panels, a
 * map, a status readout, a counter you can buy from. Two things it
 * does that /gta does not, both because this one is "/" rather than
 * a hidden page:
 *
 *   It is indexable, and carries real prose saying what WHOA is.
 *   /gta is noindexed precisely because its links duplicate this.
 *
 *   It carries the whole directory. "/" is an immersive route, so
 *   SiteChrome renders no navbar and no footer around it, and a
 *   destination not linked from this page is not reachable from the
 *   homepage at all.
 *
 * The solar system that used to live here is kept at /solar-system.
 */
export default async function Home() {
  const code = await getSessionAmbassadorCode();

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

        <TrainerCard balanceCents={wallet?.balanceCents ?? 0} signedIn={Boolean(wallet)} />
      </div>

      <section className="wt-store">
        <div className="wt-store-head">
          <h2>WHOA MART</h2>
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
          <Link href="/gtagame">/gtagame</Link>, and the homepage this replaced is still
          running at <Link href="/solar-system">/solar-system</Link>.
        </p>
      </footer>
    </div>
  );
}

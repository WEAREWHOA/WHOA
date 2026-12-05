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
  alternates: { canonical: "/whoa-town" },
  title: "WHOA Town",
  description: "The WHOAkémon front page, kept running.",
  // Hidden, like /solar-system and for the same reason: every link
  // on it points at a page that is indexed properly, so letting a
  // crawler have it would put a second copy of the site's whole
  // navigation into search competing with the pages it points at.
  // Followed, because the links are real.
  robots: { index: false, follow: true },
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
 * WHOA TOWN.
 *
 * The homepage until the rail took the front page, kept here
 * unchanged: the cover of linked panels, the map, the badge case
 * and the mart, in the format /gta established.
 *
 * Hidden now rather than deleted. It is a complete front page that
 * took real work and may well come back for a drop, and keeping it
 * running costs one prerendered route.
 *
 * Still an immersive route, unlike /solar-system, because it is not
 * a hero that needs a way out wrapped around it: it carries its own
 * directory of the whole site in the footer, and a navbar above
 * that would be the same links twice.
 */
export default async function WhoaTownPage() {
  // Not even the session is read while the card is off, which is what
  // keeps this page static. See the note on revalidate above.
  const code = WHOA_CARD_IS_LIVE ? await getSessionAmbassadorCode() : null;

  const [catalogue, wallet] = await Promise.all([
    loadCatalogue(),
    code
      ? walletForAccount(code).catch((err) => {
          console.error("Couldn't read the wallet for WHOA Town:", err);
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
          <Link href="/gtagame">/gtagame</Link>, the front page is{" "}
          <Link href="/">the rail</Link>, and the one before this is still running at{" "}
          <Link href="/solar-system">/solar-system</Link>.
        </p>
      </footer>
    </div>
  );
}

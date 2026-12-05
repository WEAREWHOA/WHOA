import type { Metadata } from "next";
import Link from "next/link";

import CoverGrid from "@/components/gta/CoverGrid";
import Hud from "@/components/gta/Hud";
import Radar from "@/components/gta/Radar";
import StoreFront from "@/components/gta/StoreFront";
import { loadCatalogue } from "@/components/whoakemon/shopData";
import { getSessionAmbassadorCode } from "@/lib/auth";
import { GTA_BRIEF } from "@/lib/gta";
import { WHOA_CARD_IS_LIVE } from "@/lib/whoaCardLaunch";
import { walletForAccount } from "@/lib/wallet";

export const metadata: Metadata = {
  title: "WHOADEGA: Ocean Beach",
  description: "The WHOADEGA, as a crime game.",
  alternates: { canonical: "/gta" },
  // Hidden, like /mystery and /whoakemon. Every link on it goes to a
  // page that is indexed properly, so letting a crawler have this
  // would put a duplicate of the site's own navigation into search,
  // competing with the pages it points at. Followed, since the links
  // are real.
  robots: { index: false, follow: true },
};

/**
 * Dynamic, because the cash counter is the signed-in account's own
 * WHOA card balance and reading the session means reading cookies.
 * The catalogue underneath is still served from its own cache, so
 * this costs a session lookup rather than a round trip to Square.
 */
export const dynamic = "force-dynamic";

export default async function GtaPage() {
  // Nothing renders the balance while the card is off, so nothing
  // reads it. See lib/whoaCardLaunch.ts.
  const code = WHOA_CARD_IS_LIVE ? await getSessionAmbassadorCode() : null;

  const [catalogue, wallet] = await Promise.all([
    loadCatalogue(),
    code
      ? walletForAccount(code).catch((err) => {
          console.error("Couldn't read the wallet for the GTA page:", err);
          return null;
        })
      : Promise.resolve(null),
  ]);

  return (
    <div className="gta">
      <div className="gta-wordmark">
        <h1>
          WHOADEGA<span>:</span> Ocean Beach
        </h1>
        <p>Nobody is chasing you</p>
      </div>

      <CoverGrid />

      <div className="gta-hud">
        <Radar />
        <div className="gta-brief">
          {GTA_BRIEF.map((line, i) => (
            <p key={line}>
              {i === 0 ? <b>BRIEF&nbsp;&nbsp;</b> : null}
              {line}
            </p>
          ))}
        </div>
        <Hud balanceCents={wallet?.balanceCents ?? 0} signedIn={Boolean(wallet)} />
      </div>

      <section className="gta-store">
        <div className="gta-store-head">
          <h2>Ammu&middot;Nation is shut</h2>
          <p>So come in here instead</p>
        </div>

        <StoreFront catalogue={catalogue} />
      </section>

      <footer className="gta-foot">
        <p>
          A parody of a loading screen, filled with WHOA&apos;s own places. No name, logo,
          typeface or character from any game is used here.
        </p>
        <p>
          The shop is real:{" "}
          <Link href="/whoadega">4847 Newport Ave, Ocean Beach</Link>. So is the{" "}
          <Link href="/shop">catalogue above</Link>.
        </p>
      </footer>
    </div>
  );
}

import type { Metadata, Viewport } from "next";

import GtaGame from "@/components/gtagame/GtaGame";
import { loadCatalogue } from "@/components/whoakemon/shopData";
import { getSessionAmbassadorCode } from "@/lib/auth";
import { walletForAccount } from "@/lib/wallet";
import { WHOA_CARD_IS_LIVE } from "@/lib/whoaCardLaunch";

export const metadata: Metadata = {
  title: "WHOADEGA: Ocean Beach",
  description: "Drive up Newport, park, go in, buy something.",
  alternates: { canonical: "/gtagame" },
  robots: { index: false, follow: true },
};

/** A fixed canvas that fills the screen. Nothing to zoom towards. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#0d0d0e",
};

export const dynamic = "force-dynamic";

export default async function GtaGamePage() {
  // Nothing renders the balance while the card is off, so nothing
  // reads it. See lib/whoaCardLaunch.ts.
  const code = WHOA_CARD_IS_LIVE ? await getSessionAmbassadorCode() : null;
  const [catalogue, wallet] = await Promise.all([
    loadCatalogue(),
    code
      ? walletForAccount(code).catch((err) => {
          console.error("Couldn't read the wallet for the GTA game:", err);
          return null;
        })
      : Promise.resolve(null),
  ]);

  return (
    <GtaGame
      catalogue={catalogue}
      balanceCents={wallet?.balanceCents ?? 0}
      signedIn={Boolean(wallet)}
    />
  );
}

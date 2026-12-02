import type { Metadata, Viewport } from "next";

import HomepageHero from "@/components/home/HomepageHero";
import WhoakemonTakeover from "@/components/home/WhoakemonTakeover";
import Town from "@/components/whoakemon/Town";
import { loadPanels } from "@/components/whoakemon/panelData";
import { HOMEPAGE_IS_WHOAKEMON } from "@/lib/homepageTakeover";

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
 * Zoom is only taken away while the game is here.
 *
 * Blocking it is normally an accessibility mistake and the ordinary
 * homepage keeps it. For the day the console is the homepage it is the
 * same call /whoakemon makes: the shell is already sized to the
 * viewport so there is nothing to zoom towards, and pinching a game
 * screen moves the device rather than the game. Every destination in
 * it is a real link in the START menu.
 */
export const viewport: Viewport = HOMEPAGE_IS_WHOAKEMON
  ? {
      width: "device-width",
      initialScale: 1,
      maximumScale: 1,
      userScalable: false,
      themeColor: "#0a0a0c",
    }
  : { width: "device-width", initialScale: 1 };

/**
 * Nothing on the ordinary homepage reads the catalogue, so it could be
 * static. Kept on a revalidate anyway: the rocket links at a planet
 * that is not open yet, and when it opens this page should pick that
 * up without waiting for an unrelated deploy. The same window suits
 * the game's shop counter, which is the other thing served from here
 * while the takeover is on, so there is one number rather than two.
 */
export const revalidate = 300;

export default async function Home() {
  // One day only. lib/homepageTakeover.ts is the switch and says so.
  if (HOMEPAGE_IS_WHOAKEMON) {
    const panels = await loadPanels();
    return (
      <WhoakemonTakeover backdrop={<HomepageHero motion="still" />}>
        <Town panels={panels} />
      </WhoakemonTakeover>
    );
  }

  return <HomepageHero />;
}

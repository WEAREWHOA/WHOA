import type { Metadata } from "next";

import HomepageHero from "@/components/home/HomepageHero";

export const metadata: Metadata = {
  title: "The solar system",
  description: "WHOA's first homepage, kept running.",
  alternates: { canonical: "/solar-system" },
  // Archived rather than deleted, which is a different thing from
  // published. Every planet on it is a link to a page that is
  // indexed properly, so letting a crawler have this would put a
  // second copy of the site's navigation into search competing with
  // the pages it points at. Followed, because the links are real.
  robots: { index: false, follow: true },
};

/**
 * The homepage that used to be at "/".
 *
 * Archived here unchanged when WHOA Town took the front page: the
 * orrery, the planet links, the psychedelic canvas and the rocket
 * trail, exactly as they were. Nothing about it was retired, it just
 * stopped being the first thing anybody saw.
 *
 * Not an immersive route, on purpose. At "/" it was the whole screen
 * and carried its own navigation in the planets; here it is a page
 * somebody arrived at deliberately, and the ordinary navbar and
 * footer around it are the way back out.
 */
export default function SolarSystemPage() {
  return <HomepageHero />;
}

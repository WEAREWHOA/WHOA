"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import BottomNav from "@/components/BottomNav";

export default function SiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // The POS register is a standalone app screen, not a marketing page — no
  // site nav/footer wrapped around it.
  //
  // "/" is NOT in this list. The front page used to be immersive, which
  // is why it grew a directory and a block of prose in its own footer:
  // with no navbar and no site footer around it, anything it did not
  // link to was unreachable from the homepage. It has the real navbar
  // and the real footer now, so both of those came back out rather than
  // being shown twice.
  const isImmersive =
    pathname?.startsWith("/pos") ||
    // /water is the QR landing on an H2WHOA bottle: still its own sealed
    // thing, with its own way into the site.
    //
    // /go is not, any more. It used to be the SSBD experience, a gated
    // room with its own doors, and a navbar around that would have been
    // a way out of something built to be walked through. It is now a
    // plain landing page for a URL printed on flyers, and the first
    // thing somebody who scans one needs is the rest of the site.
    pathname?.startsWith("/water") ||
    // /box is the same shape: the card inside a WHOA Gift Box is the
    // only way to it, so it keeps its own warm palette and its own
    // three ways into the site rather than a navbar around a thank you.
    pathname?.startsWith("/box") ||
    // /whoakemon is a handheld that fills the screen and does not
    // scroll. A navbar above a console is a picture of a console.
    pathname?.startsWith("/whoakemon") ||
    // /gtagame is a canvas that fills the screen and does not scroll.
    // A navbar over a game is a navbar over a game.
    pathname?.startsWith("/gtagame") ||
    // A scan viewer fills the screen and is dragged around with the
    // same gestures that would otherwise scroll the page.
    pathname?.startsWith("/whoadega3d");

  if (isImmersive) {
    return <main className="flex flex-1 flex-col">{children}</main>;
  }

  return (
    <>
      <Navbar />
      {/* pb clears the fixed BottomNav on mobile (including its raised
          Shop button, which pokes up above the bar) so page content and
          the Footer never sit underneath it. */}
      <main className="flex flex-1 flex-col pb-24 md:pb-0">{children}</main>
      <Footer />
      <BottomNav />
    </>
  );
}

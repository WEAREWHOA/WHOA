import type { Metadata } from "next";
import Link from "next/link";

import Rack from "@/components/rack/Rack";
import { loadRack } from "@/components/rack/rackData";

const TICKER = "IT'S US, NEVER THEM · NEW DROPS · OCEAN BEACH · ONE OF ONE · ";

export const metadata: Metadata = {
  alternates: { canonical: "/rack" },
  title: "The rail",
  description:
    "Everything WHOA is selling right now, hanging on one rail. Take a garment down to see it.",
};

/**
 * THE RAIL.
 *
 * One rail, every garment on it, and taking one down is the whole
 * page. See components/rack/Rack.tsx for why nothing unmounts.
 *
 * Not linked from anywhere yet, on purpose: it is a second front
 * door and whether it becomes the front door is a decision to make
 * after looking at it, not one to make by shipping it into the nav.
 *
 * Cached rather than dynamic. It reads the catalogue and nothing
 * about the person looking at it, so it prerenders and the five
 * minute window is the same one the shop uses.
 */
export const revalidate = 300;

export default async function RackPage() {
  const rack = await loadRack();

  return (
    <div className="rk">
      <header className="rk-top">
        <Link href="/">Home</Link>
        <span className="rk-mark">WHOA</span>
        <Link href="/shop">All stock</Link>
      </header>

      <Rack rack={rack} />

      <div className="rk-ticker" aria-hidden>
        <span className="rk-ticker-run">{TICKER.repeat(6)}</span>
      </div>
    </div>
  );
}

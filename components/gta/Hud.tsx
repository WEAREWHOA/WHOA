"use client";

import { useState } from "react";

import { WANTED_LEVELS } from "@/lib/gta";
import { WHOA_CARD_IS_LIVE } from "@/lib/whoaCardLaunch";
import { formatCents } from "@/lib/money";

/**
 * Cash in one corner, stars in the other.
 *
 * The cash is real: it is the signed-in account's WHOA card balance,
 * read on the server. Somebody with forty dollars of store credit
 * sees forty dollars, which is a better joke than a made-up number
 * and is the only part of this page that is load-bearing.
 *
 * The stars are a toy. Clicking them raises the wanted level and
 * names the offence, which is the one thing on this page that invites
 * a second click.
 */
export default function Hud({
  balanceCents,
  signedIn,
}: {
  balanceCents: number;
  signedIn: boolean;
}) {
  const [stars, setStars] = useState(0);

  return (
    <>
      <div>
        <div
          className="gta-stars"
          role="group"
          aria-label={`Wanted level, ${stars} of ${WANTED_LEVELS.length}`}
        >
          {WANTED_LEVELS.map((offence, i) => (
            <button
              key={offence}
              type="button"
              className="gta-star"
              data-lit={i < stars ? "yes" : "no"}
              aria-pressed={i < stars}
              aria-label={offence}
              onClick={() => setStars(i + 1 === stars ? i : i + 1)}
              style={{ border: 0, background: "transparent", padding: 0, cursor: "pointer" }}
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden style={{ width: "100%", height: "100%" }}>
                <path d="M12 2.5l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.6 6.1 20.7l1.2-6.6L2.5 9.5l6.6-.9L12 2.5z" />
              </svg>
            </button>
          ))}
        </div>
        <p className="gta-wanted-label">{stars > 0 ? WANTED_LEVELS[stars - 1] : "No charges. Yet."}</p>
      </div>

      {/* The cash corner is the real WHOA card balance, so it goes
          with the card until the card is on sale. A hard-coded
          number here would be the one dishonest thing on the page.
          See lib/whoaCardLaunch.ts. */}
      {WHOA_CARD_IS_LIVE && (
        <p className="gta-cash">
          {formatCents(balanceCents)}
          <small>{signedIn ? "WHOA card balance" : "Not signed in"}</small>
        </p>
      )}
    </>
  );
}

"use client";

import { useState } from "react";

import { formatCents } from "@/lib/money";
import { TOWN_BADGES } from "@/lib/whoaTown";

/**
 * Money in one corner, badges in the other.
 *
 * The money is real: it is the signed-in account's WHOA card
 * balance, read on the server and passed down. Somebody with forty
 * dollars of store credit sees forty dollars, which is a better joke
 * than an invented number and is the only load-bearing thing here.
 *
 * The badges are the toy, and they are the /gta wanted stars wearing
 * different clothes: clicking one lights it and names what it is
 * for. Clicking the highest lit badge again puts it out, so the row
 * goes both ways rather than filling once and being finished.
 *
 * Each is a real <button> with its own aria-label and aria-pressed,
 * because six unlabelled clickable divs in a row is how a decorative
 * flourish becomes six unexplained stops for somebody on a screen
 * reader.
 */
export default function TrainerCard({
  balanceCents,
  signedIn,
  /**
   * False until the WHOA card is on sale, which is most of what this
   * component does. Without it the row reads "$0.00 / Not signed in"
   * to every single visitor, for a card none of them can buy yet.
   * The badges stand on their own, so the row is dropped rather than
   * faked. See lib/whoaCardLaunch.ts.
   */
  showMoney,
}: {
  balanceCents: number;
  signedIn: boolean;
  showMoney: boolean;
}) {
  const [lit, setLit] = useState(0);

  return (
    <div className="wt-trainer" data-money={showMoney ? "yes" : "no"}>
      {showMoney && (
        <p className="wt-money">
          <span className="wt-money-label">MONEY</span>
          <span className="wt-money-value">{formatCents(balanceCents)}</span>
          <small>{signedIn ? "WHOA card balance" : "Not signed in"}</small>
        </p>
      )}

      <p className="wt-trainer-head">BADGE CASE</p>

      <div
        className="wt-badges"
        role="group"
        aria-label={`Badge case, ${lit} of ${TOWN_BADGES.length} earned`}
      >
        {TOWN_BADGES.map((badge, i) => (
          <button
            key={badge.name}
            type="button"
            className="wt-badge"
            data-lit={i < lit ? "yes" : "no"}
            aria-pressed={i < lit}
            aria-label={`${badge.name}. ${badge.earned}.`}
            onClick={() => setLit(i + 1 === lit ? i : i + 1)}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path
                d="M12 2.2 L19.6 6.4 L19.6 14.1 Q19.6 19 12 21.8 Q4.4 19 4.4 14.1 L4.4 6.4 Z"
                fill="currentColor"
                stroke="rgba(0,0,0,0.45)"
                strokeWidth="1.1"
              />
              <circle cx="12" cy="11" r="3.1" fill="rgba(255,255,255,0.78)" />
            </svg>
          </button>
        ))}
      </div>

      <p className="wt-badge-label">
        {lit > 0 ? TOWN_BADGES[lit - 1].earned : "No badges. Yet."}
      </p>
    </div>
  );
}

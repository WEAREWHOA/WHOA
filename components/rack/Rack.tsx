"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type { Rack as RackData, RackGarment } from "@/components/rack/rackData";
import { formatCents } from "@/lib/money";

/**
 * The rail.
 *
 * One rail, every garment hanging off it, and taking one down is the
 * whole interaction. Click a garment and it lifts off the rail and
 * comes forward; the rest stay where they are, blurred and dimmed,
 * so you can see what you took it out of. Click again, or press Esc,
 * and it goes back.
 *
 * WHY THE GARMENTS NEVER UNMOUNT
 *
 * The obvious build is two views: a rail, and a product view that
 * replaces it. That version cannot do the one thing this page is
 * for, because a garment that unmounts and remounts somewhere else
 * cannot animate between the two places. Every garment here stays in
 * the same DOM node at the same point on the rail for the whole
 * visit, and "pulled out" is a transform on that node. The browser
 * interpolates it because it is the same element, and it is composited
 * because it is only ever transform and opacity.
 *
 * That also means the reach-in is reversible for free: there is no
 * second view to get back from.
 *
 * WHAT MAKES IT LOOK REAL, WHICH IS NOT THE CODE
 *
 * Soft wall gradient, a rail with a real specular line, a hanger
 * hook drawn per garment, a contact shadow under each one, and a
 * hang angle that varies a degree or two per item so the rail is not
 * a ruler. All of that is set dressing worth maybe a fifth of it.
 *
 * The other four fifths is the photography, and no amount of CSS
 * substitutes for it: every garment shot on a hanger, same wall,
 * same light, same distance, ideally cut out to transparent PNG. The
 * page is built to look its best with those and to stay presentable
 * without them, which is why the wall is near white rather than the
 * blue-grey it wants to be.
 */
export default function Rack({ rack }: { rack: RackData }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [face, setFace] = useState<"front" | "back">("front");
  const [added, setAdded] = useState<string | null>(null);
  const railRef = useRef<HTMLDivElement>(null);

  const open = rack.garments.find((g) => g.id === openId) ?? null;

  const take = useCallback((id: string) => {
    setOpenId((current) => (current === id ? null : id));
    // Always front first. Turning one garment round and then opening
    // another should not show you the back of something you have not
    // seen the front of.
    setFace("front");
  }, []);

  // Esc puts it back, and the arrows walk the rail. A page whose only
  // control is a click target is a page somebody on a keyboard cannot
  // browse, and the arrows are genuinely the nicest way to use this.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && openId) {
        setOpenId(null);
        return;
      }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const list = rack.garments;
      if (list.length === 0) return;
      e.preventDefault();
      const step = e.key === "ArrowRight" ? 1 : -1;
      const at = openId ? list.findIndex((g) => g.id === openId) : -1;
      const next = at < 0 ? (step > 0 ? 0 : list.length - 1) : (at + step + list.length) % list.length;
      setOpenId(list[next].id);
      setFace("front");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId, rack.garments]);

  if (rack.error) {
    return (
      <p className="rk-shut">
        {rack.error}{" "}
        <Link href="/shop">Go to the shop</Link>
      </p>
    );
  }

  return (
    <div className="rk-room" data-open={open ? "yes" : "no"}>
      {/* Clicking the wall puts the garment back, which is what
          clicking away from a thing you picked up should do. It is a
          div rather than a button because it is the whole wall; the
          keyboard route out of here is Esc, handled above. */}
      <div
        className="rk-wall"
        onClick={() => setOpenId(null)}
        aria-hidden
        data-live={open ? "yes" : "no"}
      />

      <div className="rk-rail-wrap" ref={railRef}>
        <div className="rk-rail" aria-hidden />

        <ul className="rk-hangers">
          {rack.garments.map((garment, i) => (
            <Hanger
              key={garment.id}
              garment={garment}
              index={i}
              count={rack.garments.length}
              open={openId === garment.id}
              dimmed={Boolean(openId) && openId !== garment.id}
              face={openId === garment.id ? face : "front"}
              onTake={take}
            />
          ))}
        </ul>
      </div>

      {/* The card under the garment. Outside the rail so it is not
          transformed with it, and aria-live so the name of whatever
          you just took down is announced rather than silently
          swapped. */}
      <div className="rk-card" data-show={open ? "yes" : "no"} aria-live="polite">
        {open && (
          <>
            <p className="rk-card-name">
              {open.name}
              {!open.inStock && <span className="rk-card-gone">Sold out</span>}
            </p>
            {open.blurb && <p className="rk-card-blurb">{open.blurb}</p>}
            {open.priceCents !== null ? (
              <p className="rk-card-price">{formatCents(open.priceCents)}</p>
            ) : (
              <p className="rk-card-price rk-card-noprice">See the shop for price</p>
            )}

            <div className="rk-card-row">
              <div className="rk-face" role="group" aria-label="Which side to show">
                  <button
                    type="button"
                    aria-pressed={face === "front"}
                    onClick={() => setFace("front")}
                  >
                    FRONT
                  </button>
                  <button
                    type="button"
                    aria-pressed={face === "back"}
                    onClick={() => setFace("back")}
                  >
                    BACK
                  </button>
                </div>

              <Link className="rk-see" href={open.href}>
                See availability
              </Link>

              {open.inStock && (
                <Link
                  className="rk-take"
                  href={open.href}
                  data-done={added === open.id ? "yes" : "no"}
                  onClick={() => setAdded(open.id)}
                >
                  {added === open.id ? "Opening…" : "Take it"}
                </Link>
              )}
            </div>
          </>
        )}
      </div>

      <p className="rk-hint" data-show={open ? "no" : "yes"}>
        Click a garment to take it off the rail. Arrow keys walk the rail.
      </p>
    </div>
  );
}

/**
 * One garment on the rail.
 *
 * Positioned by index as a percentage across the rail rather than by
 * flex, because the pulled-out state has to translate it back to the
 * middle of the room and that needs a known starting offset.
 */
function Hanger({
  garment,
  index,
  count,
  open,
  dimmed,
  face,
  onTake,
}: {
  garment: RackGarment;
  index: number;
  count: number;
  open: boolean;
  dimmed: boolean;
  face: "front" | "back";
  onTake: (id: string) => void;
}) {
  // Evenly spaced, with the ends inset far enough that a wide
  // garment at either end still sits inside the brackets.
  const at = count === 1 ? 50 : 11 + (index / (count - 1)) * 78;
  // A couple of degrees either way, stable per garment rather than
  // random per render, so the rail is not a ruler and does not
  // reshuffle itself when React re-renders.
  const lean = ((index * 37) % 5) - 2;
  // Hanging height varies a little too: shoulders do not line up on a
  // real rail because hooks sit at different depths.
  const drop = ((index * 23) % 7) - 3;

  const src = face === "back" ? garment.back : garment.front;

  return (
    <li
      className="rk-hanger"
      style={
        {
          left: `${at}%`,
          "--count": count,
          "--lean": `${lean}deg`,
          "--drop": `${drop}px`,
          // Later garments sit in front, so the overlap reads as a
          // packed rail rather than as a flat row. The open one goes
          // above everything.
          zIndex: open ? 40 : 10 + index,
        } as React.CSSProperties
      }
      data-open={open ? "yes" : "no"}
      data-dimmed={dimmed ? "yes" : "no"}
    >
      <button
        type="button"
        className="rk-grab"
        onClick={(e) => {
          e.stopPropagation();
          onTake(garment.id);
        }}
        aria-pressed={open}
        aria-label={
          open
            ? `Put ${garment.name} back on the rail`
            : `Take ${garment.name} off the rail${
                garment.priceCents !== null ? `, ${formatCents(garment.priceCents)}` : ""
              }`
        }
      >
        {/* Square's own photo at the size this renders. next/image
            would route it back through the optimiser for no gain,
            and these are already the sizes Square serves. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="rk-garment" src={src} alt={garment.name} loading="lazy" decoding="async" />
      </button>
    </li>
  );
}

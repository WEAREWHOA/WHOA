"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { BOOT_MS } from "@/lib/homepageTakeover";

const TICK_MS = 40;

/**
 * The homepage coming apart, and WHOA Town underneath it.
 *
 * Two things are on the page at once and only one of them is real.
 * `backdrop` is the actual homepage, mounted and animating, with the
 * glitch worked over the top of it: the solar system really is still
 * turning under the tearing. A screenshot would have been cheaper and
 * would have been wrong within a week of the next homepage change.
 *
 * The game is mounted the whole time rather than after the bar fills.
 * It is position: fixed and covers the viewport, so "revealing" it is
 * lifting the boot screen off, and mounting it up front means the
 * thing being waited for is genuinely ready when the waiting ends
 * instead of starting to load at the moment the bar says it finished.
 *
 * Skippable by any key, click or tap, because a loading bar for
 * something already loaded is a stunt and the person who came here to
 * buy a hoodie did not ask for it.
 */
export default function WhoakemonTakeover({
  backdrop,
  children,
}: {
  backdrop: ReactNode;
  children: ReactNode;
}) {
  const [pct, setPct] = useState(0);
  const [booting, setBooting] = useState(true);
  // Rendered only while booting, then dropped: the homepage is a prop
  // in both senses, and leaving the solar system animating underneath
  // a game forever would cost a phone its battery for nothing.
  const [showBackdrop, setShowBackdrop] = useState(true);
  const done = useRef(false);

  useEffect(() => {
    function finish() {
      if (done.current) return;
      done.current = true;
      setPct(100);
      setBooting(false);
      // One frame after the boot screen goes, so the homepage is not
      // torn down in the same paint that reveals the game.
      setTimeout(() => setShowBackdrop(false), 400);
    }

    const started = Date.now();
    const timer = window.setInterval(() => {
      const ratio = (Date.now() - started) / BOOT_MS;
      if (ratio >= 1) {
        finish();
        window.clearInterval(timer);
        return;
      }
      setPct(Math.round(ratio * 100));
    }, TICK_MS);

    // Any input at all. Capture, so a press that would otherwise land
    // on the game behind the boot screen skips it instead.
    const opts = { capture: true } as const;
    window.addEventListener("keydown", finish, opts);
    window.addEventListener("pointerdown", finish, opts);
    window.addEventListener("touchstart", finish, opts);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("keydown", finish, opts);
      window.removeEventListener("pointerdown", finish, opts);
      window.removeEventListener("touchstart", finish, opts);
    };
  }, []);

  // One number, shared. The sequence in CSS and the bar in React have
  // to finish together or the picture is still tearing itself apart
  // after the bar says it is done.
  const dur = { "--boot-dur": `${BOOT_MS}ms` } as CSSProperties;

  return (
    <>
      {showBackdrop && (
        <>
          <div
            className="whoa-boot-stage"
            style={dur}
            aria-hidden
            data-fading={booting ? "no" : "yes"}
          >
            {backdrop}
          </div>
          {/* The same frame again, offset and screened for a few frames
              at each hit. A true RGB split needs three copies; at this
              size and this speed one is indistinguishable from three
              and costs a third as much. Dropped the moment the boot
              ends, like the stage it copies. */}
          {booting && (
            <div className="whoa-boot-ghost" style={dur} aria-hidden>
              {backdrop}
            </div>
          )}
        </>
      )}

      {booting && (
        <div className="whoa-boot" role="status" aria-live="polite" style={dur}>
          <span className="whoa-boot-tear whoa-boot-tear--a" style={dur} aria-hidden />
          <span className="whoa-boot-tear whoa-boot-tear--b" style={dur} aria-hidden />
          <span className="whoa-boot-scan" aria-hidden />
          <span className="whoa-boot-flash" style={dur} aria-hidden />

          <div className="whoa-boot-hud">
            <p className="whoa-boot-title">WHOAKÉMON</p>
            <div className="whoa-boot-bar">
              <span className="whoa-boot-fill" style={{ width: `${pct}%` }} />
            </div>
            <p className="whoa-boot-pct">
              LOADING {String(pct).padStart(3, "0")}%
            </p>
            <p className="whoa-boot-skip">press anything to skip</p>
          </div>
        </div>
      )}

      {children}
    </>
  );
}

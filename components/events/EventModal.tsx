"use client";

import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import {
  DRINK_PERK_LABEL,
  DRINK_PERK_REDEEM,
  DRINK_PERK_TEASE,
  hasDrinkPerk,
} from "@/lib/eventPerks";
import { getCurrentPriceCents, isTicketingOpen, type EventInfo } from "@/lib/events";
import { useRsvpSet } from "@/components/events/useRsvp";
import { formatCents } from "@/lib/money";

type Rect = { left: number; top: number; width: number; height: number };

/**
 * Where the card animates from and back to.
 *
 * Null when there is no card on screen to grow out of, which is what
 * arriving on /events?event=<id> from an event's own page looks like.
 * It opens from the middle instead of from nowhere.
 */
function rectFromDomRect(r: DOMRect | null): Rect {
  if (!r) {
    const target = computeTargetRect();
    return { ...target, left: target.left + target.width / 2, top: target.top + target.height / 2, width: 0, height: 0 };
  }
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

function computeTargetRect(): Rect {
  const width = Math.min(560, window.innerWidth * 0.92);
  const height = Math.min(700, window.innerHeight * 0.86);
  return {
    left: (window.innerWidth - width) / 2,
    top: (window.innerHeight - height) / 2,
    width,
    height,
  };
}

export default function EventModal({
  event,
  originRect,
  closing,
  onClose,
  onCheckout,
}: {
  event: EventInfo;
  originRect: DOMRect | null;
  closing: boolean;
  onClose: () => void;
  onCheckout?: (event: EventInfo) => void;
}) {
  const [pos, setPos] = useState<Rect>(() => rectFromDomRect(originRect));
  const [flipped, setFlipped] = useState(false);
  const [mounted, setMounted] = useState(false);
  const rsvped = useRsvpSet();
  const isIn = rsvped.has(event.id);
  const priceCents = getCurrentPriceCents(event);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    const raf1 = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setPos(computeTargetRect());
        setFlipped(true);
        setMounted(true);
      });
    });
    return () => cancelAnimationFrame(raf1);
  }, []);

  useEffect(() => {
    function handleResize() {
      setPos(computeTargetRect());
    }
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const displayPos = closing ? rectFromDomRect(originRect) : pos;
  const displayFlipped = closing ? false : flipped;

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  const [c1, c2, c3] = event.gradient;

  return (
    <div
      className="fixed inset-0 z-50 transition-opacity duration-300"
      style={{ opacity: closing || !mounted ? 0 : 1 }}
      onClick={onClose}
    >
      <div aria-hidden className="absolute inset-0 bg-black/80 backdrop-blur-sm" />

      <div
        className="event-modal-pos fixed overflow-hidden rounded-2xl border border-white/15 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)]"
        style={
          {
            left: displayPos.left,
            top: displayPos.top,
            width: displayPos.width,
            height: displayPos.height,
            "--accent": event.accent,
          } as React.CSSProperties
        }
        onClick={(e: ReactMouseEvent) => e.stopPropagation()}
      >
        <div className={`event-modal-flip ${displayFlipped ? "is-flipped" : ""}`}>
          <div className="event-modal-face flex flex-col overflow-hidden p-5" aria-hidden={displayFlipped}>
            <div
              aria-hidden
              className="absolute inset-0 -z-10"
              style={{ background: `linear-gradient(160deg, ${c1} 0%, ${c2} 55%, ${c3} 100%)` }}
            />
            {event.imageUrl && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={event.imageUrl} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover" />
                <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/25 to-black/40" />
              </>
            )}
            <div aria-hidden className="event-card-noise absolute inset-0 -z-10" />
            <span className="text-psychedelic font-display text-2xl tracking-wide">WHOA</span>
            <h3 className="font-display mt-2 text-3xl leading-none text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
              {event.title}
            </h3>
            <p className="mt-3 text-sm font-semibold text-white/90">
              {event.dateLabel} · {event.timeLabel}
            </p>
          </div>

          <div
            className="event-modal-face event-modal-face-back flex flex-col overflow-y-auto bg-surface-raised p-6 text-foreground"
            aria-hidden={!displayFlipped}
          >
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute top-4 right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-border-strong bg-surface-raised text-lg text-muted hover:text-foreground"
            >
              ×
            </button>

            <div
              aria-hidden
              className="relative -mx-6 -mt-6 mb-5 h-28 shrink-0 overflow-hidden"
              style={{ background: `linear-gradient(160deg, ${c1} 0%, ${c2} 55%, ${c3} 100%)` }}
            >
              {event.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={event.imageUrl} alt="" className="h-full w-full object-cover" />
              )}
            </div>

            <span className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">
              {event.venue}
            </span>
            <h2 className="font-display mt-1 text-3xl tracking-wide" style={{ color: event.accent }}>
              {event.title}
            </h2>

            <div className="mt-2 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
              <span>{event.dateLabel}</span>
              <span className="text-muted">·</span>
              <span>{event.timeLabel}</span>
            </div>

            {event.lineup && (
              <ul className="mt-4 space-y-0.5">
                {event.lineup.map((act) => (
                  <li key={act} className="font-display text-xl leading-tight">
                    {act}
                  </li>
                ))}
              </ul>
            )}

            {event.details && (
              <ul className="mt-4 space-y-1.5">
                {event.details.map((line) => (
                  <li key={line} className="text-sm leading-snug text-muted">
                    {line}
                  </li>
                ))}
              </ul>
            )}

            <p className="mt-4 text-sm font-semibold">{event.venue}</p>
            <p className="text-sm text-muted">{event.location}</p>

            {event.tags && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {event.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-border-strong px-2 py-0.5 text-[0.65rem] font-semibold tracking-wide text-muted uppercase"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {/* Directly above the button, because it is the reason to
                press it. Shown only while RSVPs are still open: after
                the night, "RSVP ahead" is an offer nobody can take. */}
            {hasDrinkPerk(event) && isTicketingOpen(event) && (
              <p className="border-flame-2/50 bg-flame-2/10 text-flame-ink mt-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed">
                <span aria-hidden>🍹</span>
                <span>
                  {isIn ? (
                    <>
                      <strong className="font-semibold">{DRINK_PERK_LABEL}</strong>{" "}
                      <span className="text-muted">{DRINK_PERK_REDEEM}</span>
                    </>
                  ) : (
                    DRINK_PERK_TEASE
                  )}
                </span>
              </p>
            )}

            {/* An event with its own external ticketing gets exactly one
                CTA — an outbound Buy Tickets link — never alongside an
                in-app RSVP button. Real RSVP/ticket checkout is only for
                events we run. */}
            <div className="mt-auto flex flex-col gap-3 pt-6">
              {!isTicketingOpen(event) ? (
                <span className="w-full cursor-not-allowed rounded-full border border-border-strong px-6 py-3 text-center text-sm font-semibold tracking-wide text-muted uppercase">
                  Event Ended
                </span>
              ) : event.href ? (
                <a
                  href={event.href}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full rounded-full px-6 py-3 text-center text-sm font-semibold tracking-wide uppercase transition-colors btn-flame"
                >
                  Buy Tickets
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => onCheckout?.(event)}
                  className={`w-full rounded-full px-6 py-3 text-sm font-semibold tracking-wide uppercase transition-colors ${
                    isIn ? "bg-white text-black" : "btn-flame"
                  }`}
                >
                  {isIn ? "You're in ✓" : priceCents > 0 ? `Buy Ticket ${formatCents(priceCents)}` : "Free RSVP"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

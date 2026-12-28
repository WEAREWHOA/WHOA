"use client";

import { useState } from "react";

/**
 * The last thing Square is told.
 *
 * With this off, Square receives payments and nothing else: it holds
 * no catalogue the shop depends on, writes no stock, and hears about
 * no product. That is the end of the move.
 *
 * It stays on while a Square Terminal is on the shop floor, because a
 * Terminal cannot ring up something it has never heard of.
 */

export default function SquarePushPanel({ on }: { on: boolean }) {
  const [now, setNow] = useState(on);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function set(next: boolean) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/square-push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ on: next }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: string };
      if (body.ok) setNow(next);
      else setError(body.error ?? "Couldn't change it.");
    } catch (err) {
      console.error("Couldn't change the Square push setting:", err);
      setError("Couldn't reach the shop. Nothing changed.");
    }
    setBusy(false);
  }

  return (
    <div className="mt-4 rounded-xl border border-border p-4">
      <h4 className="font-semibold">Sending products out to Square</h4>

      <p className="mt-1 text-sm">
        {now ? (
          <>
            Products saved here are <span className="font-semibold">sent to Square</span> so the
            till can ring them up. One way: nothing is ever read back.
          </>
        ) : (
          <>
            Nothing is sent to Square. It{" "}
            <span className="font-semibold">takes payments and nothing else.</span>
          </>
        )}
      </p>

      <p className="mt-3 text-sm text-muted">
        {now
          ? "Turn this off once the WHOA register has replaced the Square Terminal. Square keeps the items it already has, so the till goes on working with them and simply stops hearing about anything new."
          : "Turn it back on if a Square Terminal is being used again. Products save either way; this only decides whether Square is told about them."}
      </p>

      <button
        type="button"
        onClick={() => void set(!now)}
        disabled={busy}
        className={
          now
            ? "border-border-strong mt-3 rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase disabled:opacity-40"
            : "ba-btn mt-3 disabled:opacity-40"
        }
      >
        {busy ? "SAVING…" : now ? "Stop sending to Square" : "START SENDING TO SQUARE"}
      </button>

      {error && (
        <p className="border-flame-1/40 bg-flame-1/10 text-flame-ink mt-3 rounded-lg border px-4 py-3 text-sm">
          {error}
        </p>
      )}
    </div>
  );
}

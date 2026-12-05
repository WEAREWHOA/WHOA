"use client";

import { useState, type FormEvent } from "react";

import { subscribeCardWaitlistAction } from "@/app/newsletter/actions";
import HumanCheck, { type HumanCheckValue } from "@/components/forms/HumanCheck";

/**
 * The email box on the WHOA card's holding page.
 *
 * Email only, like the footer box and the Sell For Us one, for the
 * same reason: every extra field costs signups, and somebody who has
 * just been told "not yet" is the least patient person on the site.
 *
 * This box is the whole point of keeping the page rather than
 * deleting it. Every metal card already printed carries a QR that
 * lands here, so between now and launch this is where the most
 * interested people WHOA has will arrive, and the alternative to
 * taking their address is sending them to a 404.
 *
 * Says the same thing whether the address was new or already on the
 * list, so this cannot be used to check whether a given person is on
 * it.
 */
export default function CardWaitlist() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [human, setHuman] = useState<HumanCheckValue | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (state === "sending") return;
    setState("sending");
    setError(null);

    const result = await subscribeCardWaitlistAction(email, human ?? undefined).catch(() => ({
      ok: false,
      error: "Couldn't sign you up right now. Please try again later.",
    }));

    if (result.ok) {
      setState("done");
      setEmail("");
      return;
    }
    setError(result.error ?? "Couldn't sign you up. Please try again.");
    setState("idle");
  }

  if (state === "done") {
    return (
      <p className="text-flame-ink text-sm" role="status">
        You&apos;re on the list. We&apos;ll email you the day the card goes on sale.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-md flex-col gap-2">
      <label htmlFor="whoa-card-waitlist" className="sr-only">
        Email address
      </label>
      <div className="flex gap-2">
        <input
          id="whoa-card-waitlist"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          className="border-border-strong bg-surface min-w-0 flex-1 rounded-full border px-4 py-2.5 text-sm outline-none focus:border-flame-2"
        />
        <button
          type="submit"
          disabled={state === "sending"}
          className="btn-flame shrink-0 rounded-full px-5 py-2.5 text-xs font-bold tracking-wide uppercase disabled:opacity-60"
        >
          {state === "sending" ? "…" : "Notify me"}
        </button>
      </div>
      {error && (
        <p className="text-flame-ink text-xs" role="alert">
          {error}
        </p>
      )}
      <p className="text-xs text-muted">Drops, events and the card. Unsubscribe any time.</p>
      <HumanCheck onChange={setHuman} />
    </form>
  );
}

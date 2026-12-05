"use client";

import { useState, type FormEvent } from "react";

import { subscribeVendorWaitlistAction } from "@/app/newsletter/actions";
import HumanCheck, { type HumanCheckValue } from "@/components/forms/HumanCheck";

/**
 * The email box on the shut Sell For Us door.
 *
 * Email only, like the footer box and for the same reason: every extra
 * field costs signups, and somebody who has just been told "not right
 * now" is the least patient person on the site. The name and phone the
 * application asks for are worth asking when there is an application
 * to fill in.
 *
 * Says the same thing whether the address was new or already on the
 * list, so this cannot be used to check whether a given person is on
 * it.
 */
export default function WaitlistSignup() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [human, setHuman] = useState<HumanCheckValue | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (state === "sending") return;
    setState("sending");
    setError(null);

    const result = await subscribeVendorWaitlistAction(email, human ?? undefined).catch(() => ({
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
        You&apos;re on the list. We&apos;ll email you the day applications open again.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-2">
      <label htmlFor="sell-for-us-waitlist" className="sr-only">
        Email address
      </label>
      <div className="flex gap-2">
        <input
          id="sell-for-us-waitlist"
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
      <p className="text-xs text-muted">
        Crew openings, drops and events. Unsubscribe any time.
      </p>
      <HumanCheck onChange={setHuman} />
    </form>
  );
}

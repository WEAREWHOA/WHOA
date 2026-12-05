"use server";

import { recordContact, subscribe, TAG } from "@/lib/newsletter";
import { HUMAN_CHECK_ERROR, verifyHuman, type HumanCheckInput } from "@/lib/humanCheck";

/**
 * The public one: anyone can call it, because anyone can subscribe.
 *
 * It never reports whether an address was already on the list. "You're
 * already subscribed" turns a signup box into a tool for checking whether
 * a given person is on it, which isn't a question a stranger gets to ask.
 */
export async function subscribeFooterAction(
  email: string,
  human?: HumanCheckInput,
): Promise<{ ok: boolean; error?: string }> {
  // One field, so the clock floor is lowered: somebody pasting an
  // address into a footer box genuinely does it in under two seconds,
  // and a check that called that a bot would reject real signups. The
  // honeypot does most of the work here.
  const check = await verifyHuman(human ?? {}, { minSeconds: 1 });
  if (!check.ok) {
    console.warn("subscribeFooterAction rejected a submission:", check.reason);
    return { ok: false, error: HUMAN_CHECK_ERROR };
  }

  const result = await subscribe({ email, source: "footer" }).catch((err) => {
    console.error("Footer newsletter signup failed:", err);
    return { ok: false, error: "Couldn't sign you up right now. Please try again later." };
  });
  return { ok: result.ok, error: result.error };
}

/**
 * The waiting list on a closed application form.
 *
 * Its own action, not the footer one, for exactly the reason the
 * checkout opt-in below is its own: somebody who typed their address
 * into a shut door asked a specific question, and "tell me when Sell
 * For Us reopens" is answerable only if they can be told apart from
 * the general list later. Recorded as a vendor and tagged as one, so
 * reopening is an email to a segment rather than a guess.
 *
 * Says nothing about whether the address was already on the list, the
 * same as the footer action and for the same reason.
 */
export async function subscribeVendorWaitlistAction(
  email: string,
  human?: HumanCheckInput,
): Promise<{ ok: boolean; error?: string }> {
  // One field, so the same lowered clock floor as the footer box: a
  // pasted address really does arrive in under two seconds, and the
  // honeypot is doing most of the work.
  const check = await verifyHuman(human ?? {}, { minSeconds: 1 });
  if (!check.ok) {
    console.warn("subscribeVendorWaitlistAction rejected a submission:", check.reason);
    return { ok: false, error: HUMAN_CHECK_ERROR };
  }

  const result = await subscribe({
    email,
    source: "vendor",
    tags: [TAG.vendors],
  }).catch((err) => {
    console.error("Vendor waiting list signup failed:", err);
    return { ok: false, error: "Couldn't sign you up right now. Please try again later." };
  });
  return { ok: result.ok, error: result.error };
}

/**
 * The email box on the WHOA card's holding page.
 *
 * Its own action and its own tag for exactly the reason the vendor
 * one has them: launch day is an email to the people who asked, and
 * that is only possible if they can be told apart from the general
 * list a year later. Everyone who scans a card's QR between now and
 * then lands here, and they are the warmest audience the launch will
 * ever have.
 *
 * Says nothing about whether the address was already on the list,
 * the same as the other two and for the same reason.
 */
export async function subscribeCardWaitlistAction(
  email: string,
  human?: HumanCheckInput,
): Promise<{ ok: boolean; error?: string }> {
  // One field, so the same lowered clock floor as the footer box.
  const check = await verifyHuman(human ?? {}, { minSeconds: 1 });
  if (!check.ok) {
    console.warn("subscribeCardWaitlistAction rejected a submission:", check.reason);
    return { ok: false, error: HUMAN_CHECK_ERROR };
  }

  const result = await subscribe({
    email,
    source: "card-waitlist",
    tags: [TAG.cardWaitlist],
  }).catch((err) => {
    console.error("WHOA card waiting list signup failed:", err);
    return { ok: false, error: "Couldn't sign you up right now. Please try again later." };
  });
  return { ok: result.ok, error: result.error };
}

/**
 * The checkout opt-in.
 *
 * Separate from the footer action so the source is recorded correctly:
 * someone who ticked a box while buying something is a different kind of
 * subscriber from someone who typed their address into a footer, and a
 * campaign aimed at buyers should be able to tell them apart.
 *
 * `joinList` false is NOT a reason to forget them. They still bought
 * something, the Rolodex still needs the row, and the row still needs to
 * say plainly that they did not ask to be mailed — which is what the
 * `never` status recordContact writes is for. The alternative is finding
 * the address in a Square export two years later with no idea whether it
 * is allowed on a list.
 */
export async function subscribeCheckoutAction(input: {
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  joinList?: boolean;
}): Promise<{ ok: boolean }> {
  const { joinList = true, ...contact } = input;
  const tags = [TAG.customers];

  if (!joinList) {
    await recordContact({ ...contact, source: "checkout", tags }).catch((err) => {
      console.error("Couldn't record a checkout contact:", err);
    });
    return { ok: true };
  }

  const result = await subscribe({ ...contact, source: "checkout", tags }).catch((err) => {
    console.error("Checkout newsletter opt-in failed:", err);
    return { ok: false };
  });
  return { ok: result.ok };
}

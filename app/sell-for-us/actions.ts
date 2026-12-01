"use server";

import { humanCheckFromForm, verifyHuman } from "@/lib/humanCheck";
import { redirect, unstable_rethrow } from "next/navigation";
import { createAmbassador, getByEmail } from "@/lib/store";
import { recordEventSalesApplication } from "@/lib/eventSales";
import { createSession, hashPassword } from "@/lib/auth";
import { sendEventSalesApplicationNotification } from "@/lib/email";
import { recordContactInBackground, TAG } from "@/lib/newsletter";
import { SELL_FOR_US_APPLICATIONS_OPEN } from "@/lib/sellForUsOpenCall";

export async function applySellForUsAction(formData: FormData) {
  // The actual lock, and the only one that counts. Not rendering the
  // form stops people finding the door; this is what stops anyone who
  // already has the handle, whether that is an old bookmark, a page
  // cached before we closed, or a script posting at the endpoint
  // directly. Checked before the form is read, so a submission that
  // cannot be accepted never creates an account or sends staff mail.
  if (!SELL_FOR_US_APPLICATIONS_OPEN) {
    redirect("/sell-for-us");
  }

  // Before anything is read or written. A rejected submission is told
  // one generic thing whichever check it tripped, so a script learns
  // nothing from the difference.
  const human = await verifyHuman(humanCheckFromForm(formData));
  if (!human.ok) {
    console.warn("%s rejected a submission: %s", "applySellForUsAction", human.reason);
    redirect("/sell-for-us?error=human");
  }
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase();
  const phone = String(formData.get("phone") || "").trim();
  const instagram = String(formData.get("instagram") || "").trim();
  const message = String(formData.get("message") || "").trim();
  const password = String(formData.get("password") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");

  if (!name || !email || !email.includes("@") || !phone) {
    redirect("/sell-for-us?error=missing");
  }

  try {
    // Same "do they already have an account" check as the rest of the
    // site's signup flows — link the application to it instead of
    // creating a duplicate. A brand-new applicant sets a password here so
    // they can check back once approved; an existing account's password
    // is never touched by this form.
    const existing = await getByEmail(email);
    let code: string;

    if (existing) {
      code = existing.code;
    } else {
      if (password.length < 8) redirect("/sell-for-us?error=weak-password");
      if (password !== confirmPassword) redirect("/sell-for-us?error=password-mismatch");

      const passwordHash = await hashPassword(password);
      const created = await createAmbassador({ name, email, instagram, passwordHash });
      code = created.code;
      await createSession(code);
    }

    // A vendor applicant, with the phone number this form requires.
    // Recorded as a contact so staff can find them; not subscribed,
    // because applying to sell with us is not asking for marketing.
    const [firstName, ...restOfName] = name.split(/\s+/);
    recordContactInBackground({
      email,
      firstName: firstName || undefined,
      lastName: restOfName.join(" ") || undefined,
      phone,
      source: "vendor",
      tags: [TAG.vendors],
      accountCode: code,
    });

    // Best-effort. This row is a reference copy for staff; the account
    // above is the part that had to succeed, and the notification below is
    // what actually reaches a person. Letting a table hiccup throw here
    // used to drop the applicant into the generic error page *and* skip
    // the email, losing an application that was otherwise complete.
    try {
      await recordEventSalesApplication({ ambassadorCode: code, name, email, phone, instagram, message });
    } catch (recordErr) {
      console.error("recordEventSalesApplication failed:", recordErr);
    }

    // Best-effort — staff should hear about every application, but a
    // Resend hiccup must never block the submission that already
    // succeeded.
    try {
      await sendEventSalesApplicationNotification({ name, email, phone, instagram, message, code });
    } catch (emailErr) {
      console.error("sendEventSalesApplicationNotification failed:", emailErr);
    }
  } catch (err) {
    unstable_rethrow(err);
    console.error("applySellForUsAction failed:", err);
    redirect("/sell-for-us?error=server");
  }

  redirect("/sell-for-us/thank-you");
}

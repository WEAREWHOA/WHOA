"use server";

import { CAMPAIGN_LIST_IDS, savePreferences, type CampaignPreferences } from "./campaignLists";
import { portalPath, tabForMediaKind, tabForSubmitter } from "./portalNav";

import { revalidateTag } from "next/cache";
import { humanCheckFromForm, verifyHuman } from "./humanCheck";
import { safeReturnTo } from "./returnTo";
import { redirect, unstable_rethrow } from "next/navigation";
import { MUSIC_ROSTER_TAG } from "./musicRoster";
import {
  createAmbassador,
  createCustomPromoCode,
  createLink,
  deleteCustomPromoCode,
  deleteLink,
  deactivateAccount,
  getByCode,
  getByEmail,
  getCredentialsByCode,
  getCredentialsByEmail,
  setPayout,
  updateAccountInfo,
  updatePasswordHash,
} from "./store";
import { createSession, destroySession, getSessionAmbassadorCode, hashPassword, verifyPassword } from "./auth";
import { requirePortalTab } from "./portalAccess";
import { getEventById } from "./eventsStore";
import { requestEventWorkSignup } from "./eventSales";
import { saveMusicianProfile, type MusicProfileLink } from "./musicianProfiles";
import {
  ART_SIZES,
  cancelArtProductRequest,
  getArtInventory,
  getArtProfile,
  canSubmitProducts,
  WizardColumnsError,
  requestArtProductChange,
  saveArtProfile,
  submitArtProducts,
  submitWizardProduct,
  uploadArtPhoto,
  type ArtLink,
  type ArtProductChanges,
  type ArtSizeStock,
  type SubmitArtProductInput,
} from "./artCollective";
import { requestConsignment } from "./artConsignment";
import { cancelReplenishment, replenish, ReplenishError } from "./artReplenish";
import { whole } from "./artReplenishPlan";
import { deleteDraft, DraftError, saveDraft } from "./artDrafts";
import { isRedirectError } from "./actionErrors";
import { runArtProductChecks } from "./artProductChecks";
import { checkWizardHealth } from "./artWizardHealth";
import { artProductType } from "./artProductTypes";
import {
  canUploadKind,
  deleteMedia,
  isMediaKind,
  MediaError,
  uploadMedia,
  type MediaItem,
  type MediaKind,
} from "./media";
import { sendEventWorkSignupNotification, sendArtProductSubmissionNotification } from "./email";
import type { PayoutSettings } from "./types";

export async function loginAction(formData: FormData) {
  // Where the error goes back to, and where success goes on to. The
  // second is new: sign-in used to land on /portal whatever page sent
  // somebody here.
  const next = safeReturnTo(formData.get("next"), "/portal");
  const nextParam = next === "/portal" ? "" : `&next=${encodeURIComponent(next)}`;
  const from = String(formData.get("from") || "/login");
  const identifier = String(formData.get("identifier") || "").trim();
  const password = String(formData.get("password") || "");

  if (!identifier || !password) {
    redirect(`${from}?error=missing${nextParam}`);
  }

  let target: string;
  try {
    const credentials = identifier.includes("@")
      ? await getCredentialsByEmail(identifier)
      : await getCredentialsByCode(identifier);

    if (!credentials) {
      redirect(`${from}?error=notfound${nextParam}`);
    }

    const valid = await verifyPassword(password, credentials.passwordHash);
    if (!valid) {
      redirect(`${from}?error=invalid${nextParam}`);
    }

    await createSession(credentials.code);
    target = next;
  } catch (err) {
    // redirect()/notFound() work by throwing — let those pass through
    // untouched and only treat genuine failures as errors.
    unstable_rethrow(err);
    console.error("loginAction failed:", err);
    redirect(`${from}?error=server${nextParam}`);
  }

  redirect(target);
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

// Lightweight universal signup: just email + password, no confirmation
// email. This is the front door for the shared backend portal — every
// account (customer, ambassador, vendor, musician, crew) starts here as a
// plain account with just the Customer tab. Extra tabs are unlocked by a
// Super Admin (or automatically by the full /apply ambassador flow).
export async function registerAction(formData: FormData) {
  // Creating accounts is the half of this form worth protecting. Sign-in
  // deliberately has no check: it would put friction in front of every
  // returning customer, and the thing it would be defending against --
  // credential stuffing -- is better answered by rate limiting than by
  // a puzzle a script farm solves for a tenth of a cent.
  const next = safeReturnTo(formData.get("next"), "/portal");
  const nextParam = next === "/portal" ? "" : `&next=${encodeURIComponent(next)}`;
  const signupError = (code: string) => `/login?mode=signup&error=${code}${nextParam}`;

  const human = await verifyHuman(humanCheckFromForm(formData));
  if (!human.ok) {
    console.warn("registerAction rejected a submission:", human.reason);
    redirect(signupError("human"));
  }

  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");

  if (!email || !email.includes("@")) {
    redirect(signupError("missing"));
  }

  if (password.length < 8) {
    redirect(signupError("weak-password"));
  }

  let target: string;
  try {
    const existing = await getByEmail(email);
    if (existing) {
      redirect(signupError("exists"));
    }

    const name = email.split("@")[0]?.replace(/[._-]+/g, " ").trim() || "Member";
    const passwordHash = await hashPassword(password);
    const ambassador = await createAmbassador({ name, email, passwordHash });

    await createSession(ambassador.code);
    // A brand-new account still wants the "?new=1" welcome when it is
    // landing on the portal; anywhere else, the page it came from has
    // its own idea of what to show somebody who just signed up.
    target = next === "/portal" ? "/portal?new=1" : next;
  } catch (err) {
    unstable_rethrow(err);
    console.error("registerAction failed:", err);
    redirect(signupError("server"));
  }

  redirect(target);
}

export async function createLinkAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const label = String(formData.get("label") || "").trim();

  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode !== code) {
    redirect("/login");
  }

  if (!label) {
    redirect(portalPath("ambassador", "error=link"));
  }

  await createLink(code, label);
  redirect(portalPath("ambassador", "linkAdded=1"));
}

/**
 * Take the one promo code an ambassador names for themselves.
 *
 * Gated on the ambassador permission rather than just on the session
 * matching the posted code, because a promo code is worth money: any
 * code resolved at checkout takes 15% off and attributes the sale, and
 * getLinkBySlug does not care which permissions the account behind it
 * holds. Without this gate any signed-in customer could post here and
 * mint themselves a standing discount nobody approved.
 */
export async function createCustomPromoCodeAction(formData: FormData) {
  const { account } = await requirePortalTab("ambassador");
  const requested = String(formData.get("promoCode") || "");

  let result: Awaited<ReturnType<typeof createCustomPromoCode>>;
  try {
    result = await createCustomPromoCode(account.code, requested);
  } catch (err) {
    unstable_rethrow(err);
    console.error("createCustomPromoCode failed:", err);
    redirect(portalPath("ambassador", "codeError=server"));
  }

  if (!result.ok) {
    redirect(portalPath("ambassador", `codeError=${result.reason}`));
  }

  redirect(portalPath("ambassador", "codeAdded=1"));
}

export async function deleteCustomPromoCodeAction() {
  const { account } = await requirePortalTab("ambassador");

  try {
    await deleteCustomPromoCode(account.code);
  } catch (err) {
    unstable_rethrow(err);
    console.error("deleteCustomPromoCode failed:", err);
    redirect(portalPath("ambassador", "codeError=server"));
  }

  redirect(portalPath("ambassador", "codeDeleted=1"));
}

export async function deleteLinkAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const linkId = String(formData.get("linkId") || "").trim();

  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode !== code) {
    redirect("/login");
  }

  if (!linkId) {
    redirect(portalPath("ambassador", "error=link"));
  }

  await deleteLink(code, linkId);
  redirect(portalPath("ambassador", "linkDeleted=1"));
}

export async function updatePayoutAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const method = String(formData.get("method") || "").trim() as PayoutSettings["method"];
  let destination = String(formData.get("destination") || "").trim();

  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode !== code) {
    redirect("/login");
  }

  if (!code || !destination || !["venmo", "zelle"].includes(method)) {
    redirect(portalPath("ambassador", "error=payout"));
  }

  // A Venmo destination is a @handle, not a phone/email like Zelle's — if
  // someone forgets the leading @ (easy to do, unlike Zelle's field), fix
  // it up rather than sending a payment to a malformed handle.
  if (method === "venmo" && !destination.startsWith("@")) {
    destination = `@${destination}`;
  }

  await setPayout(code, { method, destination });
  redirect(portalPath("ambassador", "saved=1"));
}

/**
 * The three marketing-email checkboxes on the settings page.
 *
 * An unchecked checkbox sends nothing at all, so the state is read as
 * "is this name present" rather than by comparing a value. Reading it
 * any other way makes every unticked box indistinguishable from a field
 * that was never rendered, which is how a form like this silently stops
 * being able to turn anything off.
 */
export async function updateEmailPreferencesAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }

  const account = await getByCode(sessionCode);
  if (!account) redirect("/login");

  const preferences = Object.fromEntries(
    CAMPAIGN_LIST_IDS.map((id) => [id, formData.get(id) != null]),
  ) as CampaignPreferences;

  try {
    const result = await savePreferences({
      email: account.email,
      name: account.name,
      accountCode: account.code,
      preferences,
    });
    if (!result.ok) {
      redirect(portalPath("settings", `settingsError=${encodeURIComponent(result.error ?? "server")}`));
    }
  } catch (err) {
    unstable_rethrow(err);
    console.error("updateEmailPreferencesAction failed:", err);
    redirect(portalPath("settings", "settingsError=server"));
  }

  redirect(portalPath("settings", "emailPrefsSaved=1"));
}

export async function updateAccountInfoAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }

  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase();
  const instagram = String(formData.get("instagram") || "").trim();

  if (!name) redirect(portalPath("settings", "settingsError=missing"));
  if (!email || !email.includes("@")) redirect(portalPath("settings", "settingsError=email"));

  try {
    // Same "is this email already someone else's" check as registerAction —
    // just allow it when it's already this account's own email.
    const existing = await getByEmail(email);
    if (existing && existing.code.toUpperCase() !== code.toUpperCase()) {
      redirect(portalPath("settings", "settingsError=email-taken"));
    }
    await updateAccountInfo(code, { name, email, instagram: instagram || null });
  } catch (err) {
    unstable_rethrow(err);
    console.error("updateAccountInfoAction failed:", err);
    redirect(portalPath("settings", "settingsError=server"));
  }

  redirect(portalPath("settings", "settingsSaved=1"));
}

export async function changePasswordAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }

  const currentPassword = String(formData.get("currentPassword") || "");
  const newPassword = String(formData.get("newPassword") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");

  if (newPassword.length < 8) redirect(portalPath("settings", "settingsError=weak-password"));
  if (newPassword !== confirmPassword) redirect(portalPath("settings", "settingsError=password-mismatch"));

  try {
    const credentials = await getCredentialsByCode(code);
    if (!credentials) redirect(portalPath("settings", "settingsError=server"));

    const valid = await verifyPassword(currentPassword, credentials.passwordHash);
    if (!valid) redirect(portalPath("settings", "settingsError=wrong-password"));

    const passwordHash = await hashPassword(newPassword);
    await updatePasswordHash(code, passwordHash);
  } catch (err) {
    unstable_rethrow(err);
    console.error("changePasswordAction failed:", err);
    redirect(portalPath("settings", "settingsError=server"));
  }

  redirect(portalPath("settings", "passwordChanged=1"));
}

// Deactivates the login (see lib/store.ts's deactivateAccount) — never a
// real row delete, so orders/links/commissions/RSVPs tied to this account
// stay intact. Requires re-entering the current password first, same
// re-authenticate-before-anything-destructive posture most account
// settings pages use.
export async function deleteAccountAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }

  const password = String(formData.get("password") || "");

  try {
    const credentials = await getCredentialsByCode(code);
    if (!credentials) redirect(portalPath("settings", "settingsError=server"));

    const valid = await verifyPassword(password, credentials.passwordHash);
    if (!valid) redirect(portalPath("settings", "settingsError=wrong-password"));

    await deactivateAccount(code);
  } catch (err) {
    unstable_rethrow(err);
    console.error("deleteAccountAction failed:", err);
    redirect(portalPath("settings", "settingsError=server"));
  }

  await destroySession();
  redirect("/login?accountDeleted=1");
}

// Backs the EVENT SALES tab's per-event "Sign up to work" button. Requires
// the eventSales permission (granted by a Super Admin after a Sell For Us
// application) — it doesn't check the application itself, just the
// permission it results in, same as every other tab.
export async function signupToWorkEventAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const eventId = String(formData.get("eventId") || "").trim();

  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }

  const account = await getByCode(code);
  if (!account?.permissions.eventSales) redirect("/portal");

  const event = await getEventById(eventId);
  if (!event) redirect("/portal");

  const result = await requestEventWorkSignup(code, eventId);

  if (result.ok && result.id) {
    // Best-effort — the signup itself is already recorded either way.
    try {
      await sendEventWorkSignupNotification({
        name: account.name,
        email: account.email,
        eventTitle: event.title,
        eventDateLabel: event.dateLabel,
        signupId: result.id,
      });
    } catch (emailErr) {
      console.error("sendEventWorkSignupNotification failed:", emailErr);
    }
  }

  redirect(portalPath("event-sales", `workSignup=${result.ok ? "requested" : "error"}`));
}

// Backs the Music tab's profile form — both the initial save right after a
// Music Collective application and every edit after approval. Requires the
// music permission; an applicant whose account isn't approved yet can't
// use this to bypass review (their initial profile is saved by the
// application action itself, not this one).
export async function saveMusicianProfileAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }

  const account = await getByCode(code);
  if (!account?.permissions.music) redirect("/portal");

  const artistName = String(formData.get("artistName") || "").trim();
  if (!artistName) redirect(portalPath("music", "musicError=missing"));

  const subgenre = String(formData.get("subgenre") || "").trim();
  const tagline = String(formData.get("tagline") || "").trim();
  const bio = String(formData.get("bio") || "").trim();

  const linkFields: { label: string; field: string }[] = [
    { label: "Spotify", field: "linkSpotify" },
    { label: "Apple Music", field: "linkAppleMusic" },
    { label: "SoundCloud", field: "linkSoundCloud" },
    { label: "YouTube", field: "linkYouTube" },
    { label: "TikTok", field: "linkTikTok" },
    { label: "Instagram", field: "linkInstagram" },
    { label: "Website", field: "linkWebsite" },
  ];
  const links: MusicProfileLink[] = linkFields
    .map(({ label, field }) => ({ label, url: String(formData.get(field) || "").trim() }))
    .filter((link) => link.url.length > 0);

  try {
    await saveMusicianProfile(code, { artistName, subgenre, tagline, bio, links });
  } catch (err) {
    unstable_rethrow(err);
    console.error("saveMusicianProfileAction failed:", err);
    redirect(portalPath("music", "musicError=server"));
  }

  // An approved artist's profile is a public page now, so their own edit
  // has to reach it rather than waiting out the roster's cache.
  // The public roster is cached for five minutes; a decision has to show
  // up on the site before then. Second argument is the cache profile this
  // Next version requires -- revalidateTag(tag) alone does not
  // type-check, and "max" is what the Square webhook uses.
  revalidateTag(MUSIC_ROSTER_TAG, "max");

  redirect(portalPath("music", "musicSaved=1"));
}

const ART_LINK_FIELDS: { label: string; field: string }[] = [
  { label: "Instagram", field: "linkInstagram" },
  { label: "Etsy", field: "linkEtsy" },
  { label: "Website", field: "linkWebsite" },
  { label: "TikTok", field: "linkTikTok" },
];

/**
 * Where the artist's profile form lives, and so where saving it goes
 * back to.
 *
 * Its own page rather than the ART tab: the form was a tall thing in
 * the middle of the tab, and the tab now has a SETTINGS button that
 * opens this instead.
 */
const ART_SETTINGS_PATH = "/portal/art/settings";

// Backs the Art Collective settings page's profile form — same shape as
// saveMusicianProfileAction, plus an optional profile photo upload. A
// re-save without a new photo keeps whatever's already on file.
export async function saveArtProfileAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }

  const account = await getByCode(code);
  if (!account?.permissions.art) redirect("/portal");

  const artistName = String(formData.get("artistName") || "").trim();
  if (!artistName) redirect(`${ART_SETTINGS_PATH}?artError=missing`);

  const medium = String(formData.get("medium") || "").trim();
  const tagline = String(formData.get("tagline") || "").trim();
  const bio = String(formData.get("bio") || "").trim();
  const links: ArtLink[] = ART_LINK_FIELDS.map(({ label, field }) => ({
    label,
    url: String(formData.get(field) || "").trim(),
  })).filter((link) => link.url.length > 0);

  // A failed upload used to be logged and swallowed: the profile saved,
  // the photo silently didn't, and the artist was left staring at a form
  // that claimed success. Track it instead and say so below — the text
  // still saves, so one bad upload doesn't cost them their bio.
  let profileImageUrl: string | undefined;
  let photoFailed = false;
  const photo = formData.get("profileImage");
  if (photo instanceof File && photo.size > 0) {
    try {
      profileImageUrl = await uploadArtPhoto("profile", code, photo);
    } catch (err) {
      console.error("Failed to upload profile photo:", err);
      photoFailed = true;
    }
  }

  try {
    const existing = await getArtProfile(code);
    await saveArtProfile(code, {
      artistName,
      medium,
      tagline,
      bio,
      profileImageUrl: profileImageUrl ?? existing?.profileImageUrl ?? undefined,
      links,
    });
  } catch (err) {
    unstable_rethrow(err);
    console.error("saveArtProfileAction failed:", err);
    redirect(`${ART_SETTINGS_PATH}?artError=server`);
  }

  redirect(`${ART_SETTINGS_PATH}?artSaved=1${photoFailed ? "&artPhotoError=1" : ""}`);
}

const MAX_ART_PRODUCTS_PER_SUBMISSION = 5;
const MAX_PHOTOS_PER_PRODUCT = 5;

/**
 * More than the old form allows, because the wizard asks for at least
 * three and a 4:5 crop at 420KB each (lib/imageCrop.ts) means eight
 * still clear the 4.5MB Server Action body with room for the rest of
 * the form.
 */
const MAX_WIZARD_PHOTOS = 8;

// Backs the ART tab's "Submit products" form — up to 5 products in one
// batch (see lib/artCollective.ts's submitArtProducts), each with its own
// photos uploaded to Storage, plus the required online-only vs.
// online+retail/events choice shared by the whole batch. Sends one
// notification email per product so each can be approved individually
// right from the inbox; approving/declining the whole batch at once is a
// button in the ART ADMIN tab instead.
export async function submitArtProductsAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }

  const account = await getByCode(code);
  if (!account || !canSubmitProducts(account.permissions)) redirect("/portal");

  // Art, music and vendor share this pipeline, so the tab to return to
  // comes from what this account can actually open.
  const submitTab = tabForSubmitter(account.permissions);

  const retailChoice = String(formData.get("alsoRetailEvents") || "");
  if (retailChoice !== "yes" && retailChoice !== "no") {
    redirect(portalPath(submitTab, "artProductError=missing-choice"));
  }
  const alsoRetailEvents = retailChoice === "yes";

  // Same reasoning as the profile photo above: a product whose photos all
  // failed to upload is nearly useless in the shop, so the artist has to be
  // told rather than left to discover it after review.
  let photoFailed = false;

  const products: SubmitArtProductInput[] = [];
  for (let i = 0; i < MAX_ART_PRODUCTS_PER_SUBMISSION; i++) {
    const name = String(formData.get(`product-${i}-name`) || "").trim();
    if (!name) continue;

    const priceDollars = parseFloat(String(formData.get(`product-${i}-price`) || ""));
    const priceCents = Math.round(priceDollars * 100);
    if (!Number.isFinite(priceCents) || priceCents <= 0) {
      redirect(portalPath(submitTab, "artProductError=invalid-price"));
    }

    const files = formData
      .getAll(`product-${i}-photos`)
      .filter((f): f is File => f instanceof File && f.size > 0)
      .slice(0, MAX_PHOTOS_PER_PRODUCT);

    const photoUrls: string[] = [];
    for (const file of files) {
      try {
        photoUrls.push(await uploadArtPhoto("products", code, file));
      } catch (err) {
        console.error(`Failed to upload photo for product ${i}:`, err);
        photoFailed = true;
      }
    }

    // Only sizes with a real quantity are recorded, so an untouched grid
    // stays an empty object — "no size breakdown", not "zero of each".
    const sizeStock: ArtSizeStock = {};
    for (const size of ART_SIZES) {
      const raw = String(formData.get(`product-${i}-stock-${size}`) || "").trim();
      if (!raw) continue;
      const quantity = Number.parseInt(raw, 10);
      if (Number.isFinite(quantity) && quantity > 0) sizeStock[size] = quantity;
    }

    products.push({
      ambassadorCode: code,
      name,
      description: String(formData.get(`product-${i}-description`) || "").trim(),
      priceCents,
      size: String(formData.get(`product-${i}-size`) || "").trim(),
      sizeStock,
      details: String(formData.get(`product-${i}-details`) || "").trim(),
      photoUrls,
      alsoRetailEvents,
    });
  }

  if (products.length === 0) redirect(portalPath(submitTab, "artProductError=empty"));

  try {
    const inserted = await submitArtProducts(products);
    const profile = await getArtProfile(code);
    const artistName = profile?.artistName ?? account.name;

    for (const product of inserted) {
      // Best-effort per product — one failed notification shouldn't block
      // the others, and the submission is already safely stored either way.
      try {
        await sendArtProductSubmissionNotification({
          artistName,
          email: account.email,
          productName: product.name,
          priceCents: product.priceCents,
          alsoRetailEvents: product.alsoRetailEvents,
          productId: product.id,
        });
      } catch (emailErr) {
        console.error("sendArtProductSubmissionNotification failed:", emailErr);
      }
    }
  } catch (err) {
    unstable_rethrow(err);
    console.error("submitArtProductsAction failed:", err);
    redirect(portalPath(submitTab, "artProductError=server"));
  }

  redirect(portalPath(submitTab, `artProductSubmitted=1${photoFailed ? "&artPhotoError=1" : ""}`));
}

/**
 * One product from the ART wizard.
 *
 * Alongside submitArtProductsAction rather than replacing it: the five
 * product form still backs the music and vendor tabs, and nothing about
 * it is broken.
 *
 * EVERYTHING THE WIZARD CHECKED IS CHECKED AGAIN HERE. Not because the
 * artist is suspected of anything, but because the browser is not where
 * the rules live: the checks run client-side so somebody sees them
 * while typing, and they run here so they are true. The two agree
 * because they are the same function (lib/artProductChecks.ts) reading
 * the same type table (lib/artProductTypes.ts), rather than two lists
 * that have to be kept in step by hand.
 *
 * The photos arrive already cropped and compressed. See lib/imageCrop.ts
 * for why that cannot happen on this side.
 */
/**
 * Keep a listing without sending it.
 *
 * THE SAME FORM AND THE SAME PARSING AS SUBMITTING, minus every
 * check. That is the whole difference between the two, and it is why
 * this sits next to the submit action rather than somewhere tidier: a
 * draft is a submission earlier, and the day the form grows a field
 * both of these have to learn it.
 *
 * NOTHING IS REFUSED FOR BEING INCOMPLETE. No type, no name, no
 * photos, contradictory channels: all fine. A draft that would not
 * save until it was correct is a submission with a longer name, and
 * the point is somewhere to put work that is not finished.
 *
 * Photos ARE uploaded, so the draft is real and openable from any
 * device rather than a note in one browser. That is the one slow part
 * and the reason this is a deliberate button rather than an autosave.
 */
export async function saveArtDraftAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();

  let sessionCode: string | null | undefined;
  let account: Awaited<ReturnType<typeof getByCode>>;
  try {
    sessionCode = await getSessionAmbassadorCode();
    account = sessionCode ? await getByCode(code) : undefined;
  } catch (err) {
    console.error("Couldn't check who is saving a draft:", err);
    redirect(portalPath("art", "artProductError=wizard-offline"));
  }

  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) redirect("/login");
  if (!account || !canSubmitProducts(account.permissions)) redirect("/portal");

  const draftId = String(formData.get("draftId") || "").trim() || undefined;

  // Parsed leniently: a draft is allowed to hold nonsense, so a
  // variants field that will not parse becomes no variants rather
  // than a refusal.
  let variants: { label: string; priceCents: number; quantity: number }[] = [];
  let typeFields: Record<string, string> = {};
  try {
    const raw: unknown = JSON.parse(String(formData.get("variants") || "[]"));
    if (Array.isArray(raw)) {
      variants = raw.map((v) => {
        const row = v as { label?: unknown; priceCents?: unknown; quantity?: unknown };
        return {
          label: String(row.label ?? "").trim().slice(0, 40),
          priceCents: Math.round(Number(row.priceCents) || 0),
          quantity: Math.trunc(Number(row.quantity) || 0),
        };
      });
    }
  } catch {
    console.error("A draft's variants would not parse; saving it without them.");
  }
  try {
    const raw: unknown = JSON.parse(String(formData.get("typeFields") || "{}"));
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      typeFields = Object.fromEntries(
        Object.entries(raw as Record<string, unknown>).map(([k, v]) => [k, String(v ?? "").slice(0, 200)]),
      );
    }
  } catch {
    console.error("A draft's type fields would not parse; saving it without them.");
  }

  // Photos already on the draft, plus anything newly chosen. Kept
  // rather than replaced, so saving again after adding one does not
  // throw away the first three.
  const photoUrls = formData.getAll("keepPhotoUrl").map(String).filter(Boolean);
  const photos = formData
    .getAll("photos")
    .filter((f): f is File => f instanceof File && f.size > 0)
    .slice(0, MAX_WIZARD_PHOTOS);
  for (const file of photos) {
    try {
      photoUrls.push(await uploadArtPhoto("products", code, file));
    } catch (err) {
      // One photo failing must not lose the words somebody has
      // written. The draft saves with the rest.
      console.error("Couldn't upload a photo onto a draft:", err);
    }
  }

  const pkgL = intOrNull(formData.get("pkgL"));
  const pkgW = intOrNull(formData.get("pkgW"));
  const pkgH = intOrNull(formData.get("pkgH"));

  try {
    const id = await saveDraft({
      ambassadorCode: code,
      id: draftId,
      name: String(formData.get("name") || "").trim(),
      productType: artProductType(String(formData.get("productType") || ""))?.id ?? null,
      story: String(formData.get("story") || "").trim() || null,
      materials: String(formData.get("materials") || "").trim() || null,
      care: String(formData.get("care") || "").trim() || null,
      oneOfOne: formData.get("oneOfOne") === "1",
      variants,
      typeFields,
      photoUrls: photoUrls.slice(0, MAX_WIZARD_PHOTOS),
      weightGrams: intOrNull(formData.get("weightGrams")),
      packageCm: pkgL && pkgW && pkgH ? { l: pkgL, w: pkgW, h: pkgH } : null,
      processingDays: intOrNull(formData.get("processingDays")),
      fragile: formData.get("fragile") === "1",
      sellsOnline: formData.get("sellsOnline") === "1",
      sellsRetail: formData.get("sellsRetail") === "1",
      promosOptIn: formData.get("promosOptIn") === "1",
    });
    redirect(portalPath("art", `artDraftSaved=${encodeURIComponent(id)}`));
  } catch (err) {
    if (isRedirectError(err)) throw err;
    console.error("Couldn't save a draft:", err);
    const message =
      err instanceof DraftError
        ? [err.message, err.advice].filter(Boolean).join(" ")
        : "Couldn't save that draft.";
    redirect(portalPath("art", `artDraftError=${encodeURIComponent(message)}`));
  }
}

/** Throw a draft away. Its photographs stay in the artist's library. */
export async function deleteArtDraftAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const id = String(formData.get("draftId") || "").trim();

  const sessionCode = await getSessionAmbassadorCode().catch(() => null);
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) redirect("/login");

  try {
    await deleteDraft(code, id);
  } catch (err) {
    console.error("Couldn't delete a draft:", err);
    redirect(portalPath("art", "artDraftError=Couldn%27t+delete+that+draft."));
  }
  redirect(portalPath("art", "artDraftDeleted=1"));
}

export async function submitArtProductWizardAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();

  // THE PROLOGUE WAS THE HOLE. Everything below the first try block
  // ended in a redirect, which the wizard reads as "it worked, we are
  // navigating". These two lines did not: they read the session cookie
  // and the account out of Supabase, and if Supabase was unreachable
  // the throw escaped the action entirely. The browser got a rejected
  // promise with nothing useful in it, and the artist got the generic
  // "that didn't go through" banner with no way to find out why.
  let sessionCode: string | null | undefined;
  let account: Awaited<ReturnType<typeof getByCode>>;
  try {
    sessionCode = await getSessionAmbassadorCode();
    account = sessionCode ? await getByCode(code) : undefined;
  } catch (err) {
    console.error("Couldn't check who is submitting:", err);
    redirect(portalPath("art", "artProductError=wizard-offline"));
  }

  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }
  if (!account || !canSubmitProducts(account.permissions)) redirect("/portal");

  const bad = (reason: string) => redirect(portalPath("art", `artProductError=${reason}`));

  const type = artProductType(String(formData.get("productType") || ""));
  if (!type) bad("wizard-type");

  const name = String(formData.get("name") || "").trim();
  const story = String(formData.get("story") || "").trim();
  const materials = String(formData.get("materials") || "").trim();
  const care = String(formData.get("care") || "").trim();
  const oneOfOne = formData.get("oneOfOne") === "1";
  const sellsOnline = formData.get("sellsOnline") === "1";
  const sellsRetail = formData.get("sellsRetail") === "1";
  if (!sellsOnline && !sellsRetail) bad("wizard-channels");

  // Parsed defensively: these are strings off a form, and a variants
  // array that is not an array would otherwise reach the checks as one.
  let variants: { label: string; priceCents: number; quantity: number }[] = [];
  let typeFields: Record<string, string> = {};
  try {
    const rawVariants: unknown = JSON.parse(String(formData.get("variants") || "[]"));
    const rawFields: unknown = JSON.parse(String(formData.get("typeFields") || "{}"));
    if (!Array.isArray(rawVariants)) throw new Error("variants");
    variants = rawVariants.map((v) => {
      const row = v as { label?: unknown; priceCents?: unknown; quantity?: unknown };
      return {
        label: String(row.label ?? "").trim().slice(0, 40),
        priceCents: Math.round(Number(row.priceCents) || 0),
        quantity: Math.trunc(Number(row.quantity) || 0),
      };
    });
    if (rawFields && typeof rawFields === "object" && !Array.isArray(rawFields)) {
      typeFields = Object.fromEntries(
        Object.entries(rawFields as Record<string, unknown>).map(([k, v]) => [k, String(v ?? "").slice(0, 200)]),
      );
    }
  } catch {
    bad("wizard-invalid");
  }

  // ── PHOTOS ALREADY ON A DRAFT COUNT ────────────────────────────
  //
  // A draft's photographs are uploaded when it is saved, so by the
  // time it is submitted they are URLs rather than files. Reading
  // only the files would fail a finished draft for having no photos,
  // which is the one check that stops a submission outright.
  const keptPhotoUrls = formData.getAll("keepPhotoUrl").map(String).filter(Boolean);
  const photos = formData
    .getAll("photos")
    .filter((f): f is File => f instanceof File && f.size > 0)
    .slice(0, Math.max(0, MAX_WIZARD_PHOTOS - keptPhotoUrls.length));

  const weightGrams = intOrNull(formData.get("weightGrams"));
  const pkgL = intOrNull(formData.get("pkgL"));
  const pkgW = intOrNull(formData.get("pkgW"));
  const pkgH = intOrNull(formData.get("pkgH"));
  const packageCm = pkgL && pkgW && pkgH ? { l: pkgL, w: pkgW, h: pkgH } : null;

  // The photo count is what the checks judge, and it is the count of
  // files that actually arrived here, not what the browser said it sent.
  // Resolution is not re-checked: the originals were cropped away in the
  // browser, so this side has no way to see them, and a shrunken file is
  // not evidence either way. The wizard refuses anything under the
  // minimum at the point it can still tell.
  const failures = runArtProductChecks({
    name,
    productType: type?.id,
    story,
    materials,
    photoCount: photos.length + keptPhotoUrls.length,
    variants,
    typeFields,
    oneOfOne,
    sellsOnline,
    sellsRetail,
    weightGrams,
    packageCm,
    processingDays: intOrNull(formData.get("processingDays")),
  }).filter((c) => c.level === "fail");

  if (failures.length > 0) {
    console.error("Wizard submission failed server-side checks:", failures.map((f) => f.id));
    bad("wizard-checks");
  }

  let photoFailed = false;
  const photoUrls: string[] = [...keptPhotoUrls];
  for (const file of photos) {
    try {
      photoUrls.push(await uploadArtPhoto("products", code, file));
    } catch (err) {
      console.error("Failed to upload a wizard photo:", err);
      photoFailed = true;
    }
  }
  // Submitting with nothing to show would put a listing in the queue
  // that no reviewer can judge, so this one is worth stopping for.
  if (photoUrls.length === 0) bad("wizard-photos");

  try {
    const product = await submitWizardProduct(
      {
        ambassadorCode: code,
        name,
        description: story,
        // The "from" price. submitWizardProduct recomputes it from the
        // variants; this is the fallback for a product with none.
        priceCents: variants.length > 0 ? Math.min(...variants.map((v) => v.priceCents)) : 0,
        photoUrls,
        alsoRetailEvents: sellsRetail,
      },
      {
        productType: type!.id,
        story,
        materials,
        care,
        oneOfOne,
        variants,
        typeFields,
        weightGrams,
        packageCm,
        processingDays: intOrNull(formData.get("processingDays")),
        fragile: formData.get("fragile") === "1",
        sellsOnline,
        sellsRetail,
        promosOptIn: formData.get("promosOptIn") === "1",
      },
      // Set when this came from a saved draft, so the draft BECOMES
      // the submission rather than being copied into a second row and
      // left behind.
      String(formData.get("draftId") || "").trim() || undefined,
    );

    // A drop-off request, which is NOT a stock movement. See
    // lib/artConsignment.ts. Best-effort on purpose: a failed request
    // should not throw away a submission that is already safely stored,
    // and staff can arrange a handover by other means.
    //
    // DERIVED FROM THE CHANNEL, not from a field. It used to read a
    // `requestConsignment` checkbox the artist ticked separately, which
    // could disagree with the channels they had picked: a RETAIL piece
    // with the box unticked was approved and then never arrived, and an
    // online-only piece with it ticked put a handover in the queue for
    // something nobody was bringing in. Selling it in the shop IS the
    // request.
    if (sellsRetail) {
      try {
        await requestConsignment({
          productId: product.id,
          ambassadorCode: code,
          units: variants.reduce((sum, v) => sum + v.quantity, 0) || null,
          note: String(formData.get("consignmentNote") || "").trim() || null,
        });
      } catch (consignErr) {
        console.error("requestConsignment failed:", consignErr);
      }
    }

    const profile = await getArtProfile(code);
    try {
      await sendArtProductSubmissionNotification({
        artistName: profile?.artistName ?? account.name,
        email: account.email,
        productName: product.name,
        priceCents: product.priceCents,
        alsoRetailEvents: product.alsoRetailEvents,
        productId: product.id,
      });
    } catch (emailErr) {
      console.error("sendArtProductSubmissionNotification failed:", emailErr);
    }
  } catch (err) {
    unstable_rethrow(err);
    console.error("submitArtProductWizardAction failed:", err);
    // The one failure with a known cause and a known fix, so it gets
    // its own message rather than the generic one.
    if (err instanceof WizardColumnsError) {
      // Two different problems with two different fixes. Telling
      // somebody who has just run the migration to go and run the
      // migration is the worst answer we can give them.
      //
      // AND THE COLUMN'S NAME GOES WITH IT. Without it the screen says
      // only "the API hasn't picked the columns up yet", which is a
      // guess dressed as a diagnosis: it is equally what a single
      // column missing from a half-applied migration looks like. The
      // name is the one fact that separates them, the error has been
      // carrying it the whole time, and it is just a column of our own
      // table, so there is nothing to keep back.
      const detail = err.missing ? `&artProductColumn=${encodeURIComponent(err.missing)}` : "";
      redirect(
        portalPath(
          "art",
          err.kind === "stale-cache"
            ? `artProductError=wizard-schema-cache${detail}`
            : `artProductError=wizard-migration${detail}`,
        ),
      );
    }
    redirect(portalPath("art", "artProductError=server"));
  }

  redirect(portalPath("art", `artProductSubmitted=1${photoFailed ? "&artPhotoError=1" : ""}`));
}

/** A positive whole number from a form field, or nothing. */
function intOrNull(value: FormDataEntryValue | null): number | null {
  const n = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// --- Account media library -------------------------------------------------

/**
 * Where a media upload or delete lands when it has to navigate.
 *
 * The kind's own tab, unless the form named somewhere else. A panel
 * does not always sit on the tab its kind maps to: the Art Collective
 * uploads moved to /portal/art/settings with the profile, and sending
 * somebody to the ART tab from there is the same small wrongness that
 * used to drop flyer uploads on SETTINGS.
 *
 * safeReturnTo because this arrives in a form field and anybody can
 * put anything in one. Without it this is an open redirect.
 */
function mediaReturn(formData: FormData, kind: MediaKind): string {
  const fallback = portalPath(tabForMediaKind(kind));
  const asked = formData.get("returnTo");
  if (typeof asked !== "string" || asked.trim() === "") return fallback;
  const path = safeReturnTo(asked, fallback);
  // Media panels only ever live under the portal, so anything else is
  // either a mistake or somebody trying it on.
  return path.startsWith("/portal") ? path : fallback;
}

/**
 * Uploads one file into the signed-in account's own media folder.
 *
 * Both halves of "who is allowed to do this" are re-checked server-side and
 * never trusted from the form: the session decides whose folder it lands in,
 * and the account's own permissions decide which kinds it may use — so
 * posting `kind=vendor` from a form without the Vendor tab gets nowhere.
 */
export async function uploadMediaAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }

  const account = await getByCode(code);
  if (!account) redirect("/login");

  const kindValue = String(formData.get("kind") || "");
  if (!isMediaKind(kindValue) || !canUploadKind(kindValue, account.permissions)) {
    redirect(portalPath("settings", "mediaError=forbidden"));
  }
  const kind = kindValue as MediaKind;

  // Where to land afterwards. The kind's own tab unless the form named
  // somewhere else, because a panel does not always sit on the tab its
  // kind maps to: the art one is on /portal/art/settings. Validated
  // rather than trusted, since it arrives in a form field.
  const back = mediaReturn(formData, kind);

  const files = formData
    .getAll("media")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) redirect(`${back}?mediaError=empty`);

  let uploaded = 0;
  let firstProblem: string | null = null;

  for (const file of files) {
    try {
      await uploadMedia(code, kind, file);
      uploaded += 1;
    } catch (err) {
      unstable_rethrow(err);
      console.error("uploadMediaAction failed for one file:", err);
      // Keep going: one oversized file in a multi-select shouldn't throw
      // away the ones that were fine. Report the first reason afterwards.
      if (!firstProblem) {
        firstProblem = err instanceof MediaError ? err.message : "server";
      }
    }
  }

  if (uploaded === 0) {
    redirect(`${back}?mediaError=${encodeURIComponent(firstProblem ?? "server")}`);
  }

  redirect(
    `${back}?mediaUploaded=${uploaded}${
      firstProblem ? `&mediaError=${encodeURIComponent(firstProblem)}` : ""
    }`,
  );
}

/** Deletes one of the signed-in account's own files. */
export async function deleteMediaAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }

  // Which tab to come back to. The form carries it because the media id
  // alone does not say where somebody was standing when they pressed
  // Delete, and this used to send everyone to Settings: deleting a
  // flyer from EVENTS ADMIN dropped you on a different tab with your
  // event half-edited and gone.
  const kindValue = String(formData.get("kind") || "");
  const back = mediaReturn(formData, isMediaKind(kindValue) ? kindValue : "profile");

  const mediaId = String(formData.get("mediaId") || "").trim();
  if (!mediaId) redirect(`${back}?mediaError=missing`);

  try {
    // deleteMedia scopes to the owner in its own query too, so this can't
    // reach another account's row even if the id is guessed.
    const removed = await deleteMedia(code, mediaId);
    if (!removed) redirect(`${back}?mediaError=missing`);
  } catch (err) {
    unstable_rethrow(err);
    console.error("deleteMediaAction failed:", err);
    redirect(`${back}?mediaError=server`);
  }

  redirect(`${back}?mediaDeleted=1`);
}

/**
 * The same two jobs, for a page that is staying put.
 *
 * WHY THESE EXIST ALONGSIDE THE ACTIONS ABOVE. Those redirect, which is
 * right for a form post with no JavaScript behind it and wrong for
 * everything else: a redirect is a fresh page, and a fresh page throws
 * away whatever was typed into the rest of it. Uploading a flyer while
 * halfway through writing an event meant losing the event. These return
 * a result instead, so the panel can add the thumbnail and nothing else
 * on the page so much as blinks.
 *
 * Same checks, in the same order. Neither trusts the form about who is
 * signed in or what they may upload: the session decides whose folder
 * it lands in and the account's own permissions decide the kind.
 */
export interface MediaActionResult {
  ok: boolean;
  /** Added, newest first, for the caller to prepend. */
  items?: MediaItem[];
  /** Said plainly, already fit to show. */
  error?: string;
  /** Some of a batch worked and some did not. */
  partial?: string;
}

export async function uploadMediaInline(formData: FormData): Promise<MediaActionResult> {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    return { ok: false, error: "You have been signed out. Open the portal again and sign in." };
  }

  const account = await getByCode(code);
  if (!account) return { ok: false, error: "That account could not be found." };

  const kindValue = String(formData.get("kind") || "");
  if (!isMediaKind(kindValue) || !canUploadKind(kindValue, account.permissions)) {
    return { ok: false, error: "You do not have access to upload that kind of image." };
  }

  const files = formData
    .getAll("media")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { ok: false, error: "Choose a file to upload first." };

  const items: MediaItem[] = [];
  let firstProblem: string | null = null;

  for (const file of files) {
    try {
      items.push(await uploadMedia(code, kindValue, file));
    } catch (err) {
      unstable_rethrow(err);
      console.error("uploadMediaInline failed for one file:", err);
      // One bad file in a multi-select should not throw away the ones
      // that were fine, so the rest keep going and the first reason is
      // reported afterwards.
      if (!firstProblem) {
        firstProblem =
          err instanceof MediaError ? err.message : "Something went wrong with that upload.";
      }
    }
  }

  if (items.length === 0) {
    return { ok: false, error: firstProblem ?? "Something went wrong with that upload." };
  }
  return { ok: true, items, ...(firstProblem ? { partial: firstProblem } : {}) };
}

export async function deleteMediaInline(formData: FormData): Promise<MediaActionResult> {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    return { ok: false, error: "You have been signed out. Open the portal again and sign in." };
  }

  const mediaId = String(formData.get("mediaId") || "").trim();
  if (!mediaId) return { ok: false, error: "That file has already been removed." };

  try {
    const removed = await deleteMedia(code, mediaId);
    if (!removed) return { ok: false, error: "That file has already been removed." };
  } catch (err) {
    unstable_rethrow(err);
    console.error("deleteMediaInline failed:", err);
    return { ok: false, error: "Something went wrong deleting that. Try again." };
  }

  return { ok: true };
}

// --- An artist's own requests against their approved products ------------

/**
 * "I need this changed" or "please take this down", from the artist who
 * submitted it. Never applies anything itself — an approved product is a
 * live listing, so the change waits for staff. The account's ownership of
 * the product is enforced in the query (requestArtProductChange), not just
 * checked here.
 */
export async function requestArtProductChangeAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }

  const account = await getByCode(code);
  if (!account || !canSubmitProducts(account.permissions)) redirect("/portal");

  // Art, music and vendor share this pipeline, so the tab to return to
  // comes from what this account can actually open.
  const submitTab = tabForSubmitter(account.permissions);

  const productId = String(formData.get("productId") || "").trim();
  const action = String(formData.get("action") || "").trim();
  if (!productId || (action !== "edit" && action !== "removal")) {
    redirect(portalPath(submitTab, "artRequestError=invalid"));
  }

  const note = String(formData.get("note") || "");
  const changes: ArtProductChanges = {};

  if (action === "edit") {
    // Only fields the artist actually filled in travel as changes; a blank
    // box means "leave this alone", not "set it to empty".
    const name = String(formData.get("name") || "").trim();
    const description = String(formData.get("description") || "").trim();
    const size = String(formData.get("size") || "").trim();
    const details = String(formData.get("details") || "").trim();
    const priceRaw = String(formData.get("price") || "").trim();

    if (name) changes.name = name;
    if (description) changes.description = description;
    if (size) changes.size = size;
    if (details) changes.details = details;
    if (priceRaw) {
      const priceCents = Math.round(parseFloat(priceRaw) * 100);
      if (!Number.isFinite(priceCents) || priceCents <= 0) {
        redirect(portalPath(submitTab, "artRequestError=price"));
      }
      changes.price_cents = priceCents;
    }

    if (Object.keys(changes).length === 0) {
      redirect(portalPath(submitTab, "artRequestError=empty"));
    }
  }

  try {
    const saved = await requestArtProductChange(
      code,
      productId,
      action as "edit" | "removal",
      changes,
      note,
    );
    if (!saved) redirect(portalPath(submitTab, "artRequestError=missing"));
  } catch (err) {
    unstable_rethrow(err);
    console.error("requestArtProductChangeAction failed:", err);
    redirect(portalPath(submitTab, "artRequestError=server"));
  }

  redirect(portalPath(submitTab, "artRequestSent=1"));
}

/** Withdraws an artist's own open request before staff act on it. */
export async function cancelArtProductRequestAction(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  const sessionCode = await getSessionAmbassadorCode();
  if (!sessionCode || sessionCode.toUpperCase() !== code.toUpperCase()) {
    redirect("/login");
  }

  // Loaded for the return tab: art, music and vendor share this pipeline,
  // so where to send them back to depends on what they can open.
  const account = await getByCode(code);
  const submitTab = tabForSubmitter(account?.permissions ?? { art: false, music: false, vendor: false });

  const productId = String(formData.get("productId") || "").trim();
  if (!productId) redirect(portalPath(submitTab, "artRequestError=invalid"));

  try {
    await cancelArtProductRequest(code, productId);
  } catch (err) {
    unstable_rethrow(err);
    console.error("cancelArtProductRequestAction failed:", err);
    redirect(portalPath(submitTab, "artRequestError=server"));
  }

  redirect(portalPath(submitTab, "artRequestCancelled=1"));
}

/**
 * Why did that submission fail?
 *
 * Called by the wizard the moment a submit comes back as a failure,
 * so the banner can say what is actually wrong instead of "that didn't
 * go through". See lib/artWizardHealth.ts for what it looks at and why
 * it looks rather than fixes.
 *
 * Gated like any other action: a Server Action is a public endpoint,
 * and this one reports on the shop's internals. Only somebody who
 * could have submitted in the first place gets an answer; everybody
 * else gets the shrug the banner already gives.
 */
export async function diagnoseArtWizardAction(): Promise<string | null> {
  try {
    const sessionCode = await getSessionAmbassadorCode();
    if (!sessionCode) return null;
    const account = await getByCode(sessionCode);
    if (!account || !canSubmitProducts(account.permissions)) return null;

    const health = await checkWizardHealth();
    return health.ok ? null : health.message;
  } catch (err) {
    // The diagnosis failing is itself a diagnosis: if this cannot run,
    // the thing it checks is almost certainly the thing that is down.
    console.error("Couldn't diagnose the wizard:", err);
    return (
      "The shop could not be reached to find out what went wrong, which usually means it is " +
      "down rather than that your listing is. Try again shortly."
    );
  }
}

/**
 * An artist saying they have more of something that is already live.
 *
 * The form posts one `adding:<variationId>` field per option, so the
 * variations are read by NAME and not by position. A parallel-array
 * form zipped by index is how the product editor shifted its counts by
 * one, because a browser posts nothing at all for an empty disabled
 * field; keying each value to its own id cannot drift that way.
 */
export async function replenishArtStockAction(formData: FormData) {
  const code = await getSessionAmbassadorCode();
  if (!code) redirect("/login");

  const account = await getByCode(code);
  if (!account || !canSubmitProducts(account.permissions)) redirect("/portal");

  const productId = String(formData.get("productId") || "").trim();
  if (!productId) redirect(portalPath("art", "artReplenishError=Nothing+to+add+to."));

  // The product, read server-side rather than trusted from the form:
  // the name on the record and, more to the point, whether this sells
  // in the shop, which decides whether the count moves now or waits.
  const mine = (await getArtInventory(code)).find((item) => item.id === productId);
  if (!mine) redirect(portalPath("art", "artReplenishError=That+product+is+not+one+of+yours."));

  const lines = mine.variations.map((v) => ({
    variationId: v.id,
    variationName: v.name,
    current: v.inStock,
    adding: whole(formData.get(`adding:${v.id}`)),
  }));

  try {
    const result = await replenish({
      ambassadorCode: code,
      productId,
      productName: mine.name,
      sellsRetail: mine.sellsRetail,
      lines,
      note: String(formData.get("note") || ""),
    });
    redirect(
      portalPath(
        "art",
        `artReplenished=${result.units}&artReplenishRoute=${result.route}`,
      ),
    );
  } catch (err) {
    if (isRedirectError(err)) throw err;
    console.error("Couldn't replenish:", err);
    const message =
      err instanceof ReplenishError ? err.message : "Couldn't add that stock. Try again.";
    redirect(portalPath("art", `artReplenishError=${encodeURIComponent(message)}`));
  }
}

/** They are not bringing it after all. */
export async function cancelReplenishmentAction(formData: FormData) {
  const code = await getSessionAmbassadorCode();
  if (!code) redirect("/login");

  const id = String(formData.get("replenishmentId") || "").trim();
  if (id) {
    try {
      await cancelReplenishment(id, code);
    } catch (err) {
      if (isRedirectError(err)) throw err;
      console.error("Couldn't cancel a replenishment:", err);
    }
  }
  redirect(portalPath("art", "artReplenishCancelled=1"));
}

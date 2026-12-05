import { redirect } from "next/navigation";
import { getSessionAmbassadorCode } from "./auth";
import { getByCode } from "./store";
import type { PortalTabId } from "./portalNav";
import type { Ambassador } from "./types";
import { WHOA_CARD_IS_LIVE } from "@/lib/whoaCardLaunch";

/**
 * Who is looking at the portal, and what they're allowed to open.
 *
 * Every portal route calls this. Splitting the dashboard into routes
 * moved the permission check from one page that had to get fourteen
 * gates right in a row to one gate per page, checked on the server
 * before that page's data is fetched at all.
 */

export interface PortalAccess {
  account: Ambassador;
  can: Record<PortalTabId, boolean>;
  /** Vendor needs a slug as well as the permission to have anything to show. */
  showVendor: boolean;
}

export async function requirePortal(): Promise<PortalAccess> {
  const code = await getSessionAmbassadorCode();
  if (!code) redirect("/login?from=/portal");

  const account = await getByCode(code);
  if (!account) redirect("/login?from=/portal");

  const p = account.permissions;
  const admin = account.isSuperAdmin;
  const showVendor = p.vendor && Boolean(account.vendorSlug);



  return {
    account,
    showVendor,
    can: {
      customer: true,
      events: true,
      // Everybody has a wallet, so when the card is on sale the tab is
      // always there: it is the membership inside it that not everybody
      // has, and the tab says so rather than hiding.
      //
      // One flag rather than a hidden nav entry, because this map is
      // read by BOTH the tab bar and requirePortalTab. Hiding the link
      // alone would leave /portal/wallet open to anyone who had
      // bookmarked it. See lib/whoaCardLaunch.ts.
      wallet: WHOA_CARD_IS_LIVE,
      settings: true,
      ambassador: p.ambassador,
      vendor: showVendor,
      art: p.art,
      music: p.music,
      ssbd: p.ssbd,
      analytics: admin || p.analytics,
      // The link builder feeds the traffic numbers, so it goes to the
      // same people who read them.
      links: admin || p.analytics,
      "ba-admin": admin || p.baAdmin,
      "customer-admin": admin || p.customerAdmin,
      newsletter: admin || p.newsletter,
      reviews: admin || p.reviews,
      "events-admin": admin || p.eventsAdmin,
      // Events admins keep the door: nobody who could admit guests before
      // this tab existed loses that.
      "rsvp-admin": admin || p.rsvpAdmin || p.eventsAdmin,
      rolodex: admin || p.rolodex,
      "event-sales": p.eventSales,
      "art-admin": admin || p.artAdmin,
      "music-admin": admin || p.musicAdmin,
      blog: admin || p.blog,
      // Stock is money, and this tab writes it. Kept with the people
      // who already hold the widest views rather than given a
      // permission of its own, which would be another box to tick on
      // every account that needs it.
      inventory: admin || p.baAdmin || p.analytics,
      // Whoever moderates the map decides what a photograph submitted
      // by a stranger looks like on our front end. Kept with the
      // people who already answer for what the site publishes.
      "whoa-map": admin || p.baAdmin || p.blog,
    },
  };
}

/**
 * The same, but refuses a tab this account can't open.
 *
 * Sent back to the portal's front page rather than shown a 404: someone
 * following a stale link to a tab that was revoked should land somewhere
 * useful, not on an error.
 */
export async function requirePortalTab(tab: PortalTabId): Promise<PortalAccess> {
  const access = await requirePortal();
  if (!access.can[tab]) redirect("/portal");
  return access;
}

export type TierId = "rookie" | "rising" | "icon";

export interface Order {
  id: string;
  date: string;
  customer: string;
  saleAmount: number;
  commission: number;
}

export interface PayoutSettings {
  method: "venmo" | "zelle";
  // The phone number attached to the ambassador's Venmo or Zelle account —
  // both services identify an account by phone number, so one field covers
  // either method.
  destination: string;
}

export interface AmbassadorLink {
  id: string;
  label: string;
  slug: string;
  clicks: number;
  createdAt: string;
  // True for the one promo code the ambassador chose for themselves
  // rather than a per-channel tracking link. Both are the same kind of
  // row and both work as a promo code at checkout; this only decides
  // which part of the portal shows it, and holds them to one.
  isCustomCode: boolean;
}

// Which extra dashboard tabs an account has unlocked. Every account gets
// the Customer tab for free; these are granted by a Super Admin (or set
// automatically by the /apply ambassador flow) on top of that.
export interface AccountPermissions {
  ambassador: boolean;
  vendor: boolean;
  music: boolean;
  ssbd: boolean;
  eventsAdmin: boolean;
  // "SELL FOR US" — event/festival sales crew. Separate from `ambassador`:
  // signs up to work specific events rather than referring sales online.
  eventSales: boolean;
  // Self-service Art Collective membership — profile + submitting
  // products for the ART tab. Distinct from `vendor`, which is the
  // existing curated/static artist system.
  art: boolean;
  // Reviews art-collective product submissions (ART ADMIN tab). An artist
  // doesn't get to approve their own submissions just by having `art`.
  artAdmin: boolean;
  // ROLODEX tab: the business contact book. Off by default and granted
  // one account at a time — it holds people's personal phone numbers.
  rolodex: boolean;
  // BA ADMIN tab: every Brand Ambassador's numbers, and the payout
  // ledger. Separate from `ambassador`, which is someone's own view of
  // their own links — this one sees everybody's, and records payments.
  baAdmin: boolean;
  // CUSTOMER ADMIN tab: the directory of everyone who has ever bought
  // from WHOA, from Square's customer directory as well as this app's
  // own accounts. Off by default — it's every customer's email, phone
  // and address in one searchable list.
  customerAdmin: boolean;
  // NEWSLETTER tab: the subscriber list and the campaigns sent to it.
  // Off by default -- it can email everyone who ever signed up.
  newsletter: boolean;
  // REVIEWS tab: the moderation queue for customer product reviews.
  // Whoever holds this decides what appears under a product and what
  // goes into the structured data Google reads, so it is granted one
  // account at a time like the other admin tabs.
  reviews: boolean;
  // MUSIC ADMIN tab: approves or declines Music Collective applications
  // and manages the roster. Separate from `music`, which is an artist's
  // own profile tab -- holding that one must not let an artist approve
  // themselves.
  musicAdmin: boolean;
  // BLOG tab: writing, editing and publishing posts on /blog.
  blog: boolean;
  // ANALYTICS tab: traffic, revenue, payouts and funnels for the whole
  // business in one place. Off by default — it's the widest view of the
  // company there is, wider than any single admin tab.
  analytics: boolean;
  // Works the door (RSVP ADMIN tab): scans tickets and admits guests.
  // Separate from `eventsAdmin` on purpose — the people scanning
  // wristbands at 11pm aren't necessarily the people who should see every
  // guest list and revenue figure for every event ever held.
  rsvpAdmin: boolean;
}

// Despite the name, this now represents any backend-portal account, not
// just ambassadors — a plain customer signup and an ambassador are the same
// row, distinguished only by `permissions`.
export interface Ambassador {
  code: string;
  name: string;
  email: string;
  instagram?: string;
  createdAt: string;
  orders: Order[];
  links: AmbassadorLink[];
  payout: PayoutSettings | null;
  vendorSlug?: string;
  permissions: AccountPermissions;
  isSuperAdmin: boolean;
  squareCustomerId?: string;
}

export interface AmbassadorStats {
  clicks: number;
  orderCount: number;
  totalSales: number;
  totalCommission: number;
}

export interface ProductVariation {
  id: string;
  name: string;
  priceCents: number;
  inStock: number | null;
  /**
   * The code this thing is known by everywhere else: on a packing slip,
   * in a supplier's spreadsheet, on a printed label.
   *
   * On the variation rather than the product because that is where it
   * belongs: a shirt has no SKU, a medium black shirt does.
   *
   * CARRIED HERE SO THE CATALOGUE CAN HOLD IT. It used to live only in
   * the Square mirror (0055), which the inventory screen and the label
   * sheet read directly. Once the catalogue is ours, a SKU that only
   * exists in a mirror of somebody else's system is a SKU we are going
   * to lose. Null for the many variations that never had one.
   */
  sku: string | null;
  // Maps each Product.options[].id this variation has a choice for to the
  // chosen ProductOptionValue id (e.g. { "<size-option-id>":
  // "<medium-value-id>" }) — only populated for an item built with
  // Square's structured Item Options feature. Empty for the common case of
  // a plain variation name (e.g. "Medium / Black" as one string); AddToCart
  // falls back to a single combined dropdown when Product.options is empty.
  optionValueIds: Record<string, string>;
}

export interface ProductOptionValue {
  id: string;
  name: string;
  // Hex color (e.g. "#ff8d4e"), only meaningful when the parent
  // ProductOption.showColors is true.
  color: string | null;
}

export interface ProductOption {
  id: string;
  name: string;
  showColors: boolean;
  values: ProductOptionValue[];
}

export interface ProductCategory {
  id: string;
  name: string;
  /**
   * The Square category this one sits under, when it has a parent.
   *
   * Every Art Collective artist gets their own category nested under the
   * "Art Collective" umbrella (see getOrCreateArtistCategoryId), so this
   * is how the shop can tell an artist apart from a product type without
   * having to recognise the artist's name.
   */
  parentId?: string | null;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  imageUrl: string | null;
  // Every photo uploaded for this item, in Square's own order — imageUrl
  // is always imageUrls[0] (kept separately since most call sites only
  // ever need a single thumbnail).
  imageUrls: string[];
  variations: ProductVariation[];
  categories: ProductCategory[];
  // Square's structured Item Options (e.g. Size, Color) actually used by
  // this item's own variations, in Square's own dimension order — empty
  // for an item that just names each variation as one combined string.
  options: ProductOption[];
  // The readable URL segment this product is served at: /shop/<slug>.
  // Assigned across the whole catalog by listProducts so it's unique even
  // when two items share a name — see lib/productSlug.ts.
  slug: string;
  // Square's own last-modified timestamp (ISO). Feeds <lastmod> in the
  // sitemap so search engines re-crawl a product whose price or photos
  // actually changed instead of guessing. Null when Square omits it.
  updatedAt: string | null;
}

// US-only for now — international shipping isn't supported yet.
export interface ShippingAddress {
  line1: string;
  line2?: string;
  city: string;
  /** State for the US; province or region elsewhere. */
  state: string;
  zip: string;
  phone: string;
  /** ISO-3166 alpha-2. Defaults to US for addresses saved before
   *  international shipping existed. */
  country?: string;
}

export interface CartLine {
  variationId: string;
  productId: string;
  productName: string;
  variationName: string;
  priceCents: number;
  quantity: number;
  imageUrl: string | null;
}

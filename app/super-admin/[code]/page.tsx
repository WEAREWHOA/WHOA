import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSuperAdmin } from "@/lib/superAdmin";
import { getByCode } from "@/lib/store";
import { updateAccountPermissionsAction } from "@/app/super-admin/actions";

const PERMISSION_ROWS = [
  {
    field: "perm_ambassador",
    permission: "ambassador",
    label: "Brand Ambassador",
    hint: "Referral link, links manager, payouts, commissions.",
  },
  {
    field: "perm_vendor",
    permission: "vendor",
    label: "Artist/Vendor",
    hint: "ARTIST/VENDOR tab — needs a vendor slug set below to show data.",
  },
  {
    field: "perm_music",
    permission: "music",
    label: "Music",
    hint: "MUSIC tab — self-editable artist bio, genre, and links. Approves a Music Collective application.",
  },
  {
    field: "perm_ssbd",
    permission: "ssbd",
    label: "SSBD",
    hint: "Same Same But Different crew submissions.",
  },
  {
    field: "perm_events_admin",
    permission: "eventsAdmin",
    label: "Events Admin",
    hint: "EVENTS ADMIN tab — KPIs and guest lists for every event. Super Admins already have this.",
  },
  {
    field: "perm_art",
    permission: "art",
    label: "Art Collective",
    hint: "ART tab — self-editable artist profile and product submissions. Approves an Art Collective application.",
  },
  {
    field: "perm_art_admin",
    permission: "artAdmin",
    label: "Art Admin",
    hint: "ART ADMIN tab — approve or decline submitted products. Super Admins already have this.",
  },
  {
    field: "perm_music_admin",
    permission: "musicAdmin",
    label: "Music Admin",
    hint: "MUSIC ADMIN tab — approve or decline Music Collective applications and manage the roster. Grants access on somebody else's behalf, so it is not the same as Music Collective. Super Admins already have this.",
  },
  {
    field: "perm_event_sales",
    permission: "eventSales",
    label: "Event Sales",
    hint: "EVENT SALES tab — sign up to work events. Approves a Sell For Us application.",
  },
  {
    field: "perm_rolodex",
    permission: "rolodex",
    label: "Rolodex",
    hint: "ROLODEX tab — the business contact book (retailers, venues, suppliers, press). Holds personal phone numbers, so grant it deliberately. Super Admins already have this.",
  },
  {
    field: "perm_ba_admin",
    permission: "baAdmin",
    label: "BA Admin",
    hint: "BA ADMIN tab — every Brand Ambassador's numbers, the leaderboard, and recording payouts. Sees everyone's commission and payout details, so grant it deliberately. Super Admins already have this.",
  },
  {
    field: "perm_customer_admin",
    permission: "customerAdmin",
    label: "Customer Admin",
    hint: "CUSTOMER ADMIN tab — the searchable directory of every customer, from Square as well as this site. Shows everyone's email, phone and address, so grant it deliberately. Super Admins already have this.",
  },
  {
    field: "perm_newsletter",
    permission: "newsletter",
    label: "Newsletter",
    hint: "NEWSLETTER tab -- the subscriber list and the campaigns sent to it. Can email everyone who ever signed up, so grant it deliberately. Super Admins already have this.",
  },
  {
    field: "perm_reviews",
    permission: "reviews",
    label: "Reviews",
    hint: "REVIEWS tab -- the moderation queue for customer product reviews. Whoever holds this decides what appears under a product and what Google reads as the rating, so grant it deliberately. Super Admins already have this.",
  },
  {
    field: "perm_blog",
    permission: "blog",
    label: "Blog",
    hint: "BLOG tab — writing, editing and publishing posts on /blog. Published posts are public immediately and are what search engines read, so grant it deliberately. Super Admins already have this.",
  },
  {
    field: "perm_analytics",
    permission: "analytics",
    label: "Analytics",
    hint: "ANALYTICS tab — traffic, revenue, payouts, funnels and customer journeys for the whole business. The widest view there is, so grant it deliberately. Super Admins already have this.",
  },
  {
    field: "perm_rsvp_admin",
    permission: "rsvpAdmin",
    label: "RSVP Admin",
    hint: "RSVP ADMIN tab — scan tickets and admit guests at the door. Events Admins and Super Admins already have this.",
  },
] as const;

export default async function SuperAdminAccountPage(props: PageProps<"/super-admin/[code]">) {
  await requireSuperAdmin();
  const { code } = await props.params;
  const searchParams = await props.searchParams;
  const saved = searchParams?.saved === "1";

  const account = await getByCode(code);
  if (!account) notFound();

  return (
    <section className="mx-auto w-full max-w-2xl px-6 py-16">
      <Link href="/super-admin" className="text-sm text-muted hover:text-foreground">
        ← Back to search
      </Link>

      <span className="mt-6 block text-xs font-semibold tracking-[0.2em] text-muted uppercase">
        Super Admin
      </span>
      <h1 className="font-display mt-2 text-4xl tracking-wide">{account.name}</h1>
      <p className="mt-2 text-sm text-muted">
        {account.email} · <span className="font-mono-code">{account.code}</span>
      </p>

      {/* Where their money goes, on the page you land on when looking
          somebody up. It was only ever visible in the BA ADMIN pay run,
          and only for ambassadors who had already sold something, so
          the one question with an obvious answer -- what did this
          person give us to pay them with -- had nowhere to be asked. */}
      <div className="border-border bg-surface-raised mt-5 rounded-xl border px-5 py-4">
        <p className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">Pays out to</p>
        {account.payout ? (
          <p className="mt-1 text-sm">
            <span className="uppercase">{account.payout.method}</span>{" "}
            <span className="font-mono-code">{account.payout.destination}</span>
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted">
            Nothing set. They add it themselves in their AMBASSADOR tab; it cannot be set from
            here, so that the number money goes to is only ever one they typed.
          </p>
        )}
      </div>

      {saved && (
        <div className="mt-6 rounded-xl border border-flame-2/40 bg-flame-2/10 px-5 py-4 text-sm">
          Saved — permissions updated.
        </div>
      )}

      <form action={updateAccountPermissionsAction} className="mt-8 flex flex-col gap-5">
        <input type="hidden" name="code" value={account.code} />

        <div className="card-surface flex flex-col divide-y divide-border rounded-2xl border border-border">
          {PERMISSION_ROWS.map((row) => (
            <label key={row.field} className="flex items-start gap-3 p-4">
              <input
                type="checkbox"
                name={row.field}
                defaultChecked={account.permissions[row.permission]}
                className="mt-1 h-4 w-4 accent-flame-2"
              />
              <span>
                <span className="block text-sm font-semibold">{row.label}</span>
                <span className="block text-xs text-muted">{row.hint}</span>
              </span>
            </label>
          ))}
        </div>

        <div>
          <label htmlFor="vendor_slug" className="text-sm font-medium">
            Vendor slug
          </label>
          <input
            id="vendor_slug"
            name="vendor_slug"
            type="text"
            defaultValue={account.vendorSlug ?? ""}
            placeholder="matches a slug in lib/artists.ts"
            className="font-mono-code mt-2 w-full rounded-lg border border-border-strong bg-surface-raised px-4 py-3 text-sm outline-none focus:border-flame-2"
          />
        </div>

        <div>
          <label htmlFor="square_customer_id" className="text-sm font-medium">
            Square customer ID
          </label>
          <p className="mt-1 text-xs text-muted">
            Which Square profile the Customer tab reads purchase history from. Left empty, it&apos;s
            filled in automatically from this account&apos;s email on their next portal load. Set it
            by hand when that picks the wrong profile — someone who works the register has a POS
            profile under the same email, and its orders are the sales they rang up for other
            people, not their own shopping. Clear it to start over.
          </p>
          <input
            id="square_customer_id"
            name="square_customer_id"
            type="text"
            defaultValue={account.squareCustomerId ?? ""}
            placeholder="auto-linked by email if left empty"
            className="font-mono-code mt-2 w-full rounded-lg border border-border-strong bg-surface-raised px-4 py-3 text-sm outline-none focus:border-flame-2"
          />
        </div>

        <label className="border-flame-1/40 bg-flame-1/10 flex items-start gap-3 rounded-xl border p-4">
          <input
            type="checkbox"
            name="is_super_admin"
            defaultChecked={account.isSuperAdmin}
            className="accent-flame-1 mt-1 h-4 w-4"
          />
          <span>
            <span className="text-flame-ink block text-sm font-semibold">Super Admin</span>
            <span className="block text-xs text-muted">
              Full access to this page for every account, including granting/revoking Super
              Admin itself. Grant carefully.
            </span>
          </span>
        </label>

        <button type="submit" className="btn-flame mt-2 self-start rounded-full px-8 py-3 text-sm">
          Save changes
        </button>
      </form>
    </section>
  );
}

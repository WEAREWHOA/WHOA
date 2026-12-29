import Link from "next/link";
import { formatCents } from "@/lib/money";
import ProductPipeline from "@/components/dashboard/ProductPipeline";
import ReplenishDialog from "@/components/artCollective/ReplenishDialog";
import { replenishArtStockAction } from "@/lib/actions";
import type {
  ArtInventoryItem,
  ArtProduct,
  ArtProfile,
  ArtStats,
} from "@/lib/artCollective";

/**
 * The artist's own tab.
 *
 * TWO BUTTONS, NOT TWO FORMS. This used to open with the whole profile
 * form and close with the five-product submit form, which put the two
 * things an artist does rarely either side of the two things they
 * actually come here for: what sold, and what is in the queue. Both
 * forms now live behind a button on their own page, and the tab is the
 * figures and the work.
 */
export default function ArtTab({
  code,
  hasArtAccess,
  profile,
  stats,
  inventory,
  products,
  productSubmitted,
  productError,
  productErrorColumn,
  photoError,
}: {
  code: string;
  hasArtAccess: boolean;
  profile?: ArtProfile;
  stats: ArtStats;
  inventory: ArtInventoryItem[];
  products: ArtProduct[];
  productSubmitted?: boolean;
  productError?: string;
  /** The column the database could not find, if that is what failed. */
  productErrorColumn?: string;
  /** A photo didn't make it to storage, even though the rest saved. */
  photoError?: boolean;
}) {
  if (!hasArtAccess) {
    if (profile) {
      return (
        <div className="border-flame-2/40 bg-flame-2/10 rounded-xl border px-5 py-4 text-sm text-muted">
          Your Art Collective application for{" "}
          <span className="text-foreground font-semibold">
            {profile.artistName}
          </span>{" "}
          is in — we&apos;ll follow up by email once it&apos;s reviewed. This
          tab unlocks the moment it&apos;s approved.
        </div>
      );
    }

    return (
      <div className="border-flame-2/40 bg-flame-2/10 rounded-xl border px-5 py-4 text-sm text-muted">
        Join the WHOA Art Collective to get an ART tab here — profile, links,
        and a real product pipeline into the shop.{" "}
        <Link
          href="/art-collective/apply"
          className="text-flame font-medium hover:underline"
        >
          Apply to join
        </Link>
        .
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/portal/art/new"
          className="btn-flame rounded-full px-7 py-3 text-sm font-bold tracking-wide uppercase"
        >
          Add products
        </Link>
        <Link
          href="/portal/art/settings"
          className="border-border-strong rounded-full border px-7 py-3 text-sm font-bold tracking-wide uppercase transition-colors hover:border-flame-2/60"
        >
          Settings
        </Link>
        {profile?.artistName && (
          <span className="text-sm text-muted">{profile.artistName}</span>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card-surface rounded-xl border border-border p-5">
          <p className="text-xs text-muted uppercase">Total sales</p>
          <p className="font-display mt-1 text-3xl">
            {formatCents(stats.totalSalesCents)}
          </p>
        </div>
        <div className="card-surface rounded-xl border border-border p-5">
          <p className="text-xs text-muted uppercase">Units sold</p>
          <p className="font-display mt-1 text-3xl">{stats.itemsSold}</p>
        </div>
        <div className="card-surface rounded-xl border border-border p-5">
          <p className="text-xs text-muted uppercase">Orders</p>
          <p className="font-display mt-1 text-3xl">{stats.orderCount}</p>
        </div>
      </div>

      <div>
        <h3 className="font-display text-xl">Your inventory</h3>
        {/* No longer "synced from Square": the shop keeps its own
            catalogue and its own stock book since 0067 and 0068, and
            this reads those. Telling an artist to wait a few minutes
            for a sync that no longer happens is how somebody ends up
            refreshing at a number that was never going to change. */}
        <p className="mt-1 text-sm text-muted">
          What&apos;s sellable right now. Online, in the shop and at events all
          count against the same number.
        </p>
        {inventory.length === 0 ? (
          <p className="mt-4 rounded-xl border border-border px-5 py-4 text-sm text-muted">
            Nothing live yet. An approved product appears here as soon as it is
            listed.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {inventory.map((item) => (
              <div
                key={item.id}
                className="card-surface flex gap-4 rounded-2xl border border-border p-4"
              >
                {item.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.imageUrl}
                    alt=""
                    className="h-16 w-16 shrink-0 rounded-lg object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{item.name}</p>
                  <p className="text-xs text-muted">
                    {formatCents(item.minPriceCents)} · {item.totalStock} in
                    stock
                    {item.sellsRetail ? "" : " · online only"}
                  </p>

                  {/* THE OPTIONS, WHICH THIS CARD NEVER SHOWED. A size
                      run reading "12 in stock" tells an artist nothing
                      about which size has run out, and running out of
                      mediums is the thing they would act on. */}
                  {item.variations.length > 1 && (
                    <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                      {item.variations.map((v) => (
                        <li
                          key={v.id}
                          className={`text-xs ${v.inStock === 0 ? "text-flame-ink" : "text-muted"}`}
                        >
                          {v.name} ×{v.inStock}
                        </li>
                      ))}
                    </ul>
                  )}

                  {item.variations.length > 0 && (
                    <div className="mt-3">
                      <ReplenishDialog
                        action={replenishArtStockAction}
                        productId={item.id}
                        productName={item.name}
                        sellsRetail={item.sellsRetail}
                        variations={item.variations.map((v) => ({
                          id: v.id,
                          name: v.name,
                          inStock: v.inStock,
                        }))}
                      />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* The submissions list only. The five-product form is gone from
          this tab: the Add products button at the top opens the wizard,
          which asks the right questions for what is being listed. Music
          and vendor still get the form, because they have no wizard. */}
      <ProductPipeline
        code={code}
        products={products}
        showSubmitForm={false}
        blurb=""
        submitted={productSubmitted}
        error={productError}
        errorColumn={productErrorColumn}
        wizardPath="/portal/art/new"
        photoError={photoError}
      />
    </div>
  );
}

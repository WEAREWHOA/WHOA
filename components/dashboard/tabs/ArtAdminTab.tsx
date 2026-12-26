import Link from "next/link";

import ChecksList from "@/components/artCollective/ChecksList";
import { formatCents } from "@/lib/money";
import { ART_SIZES, totalSizeStock } from "@/lib/artCollective";
import { checkableFromRow, runArtProductChecks } from "@/lib/artProductChecks";
import { artProductType } from "@/lib/artProductTypes";
import type { ArtProduct, PendingArtBatch } from "@/lib/artCollective";
import {
  reviewArtBatchAction,
  reviewArtProductAction,
  reviewArtProductRequestAction,
} from "@/app/art-admin/actions";

function ProductRow({ product }: { product: PendingArtBatch["products"][number] }) {
  // Only a wizard submission has the structured fields the checks read,
  // and product_type is what the wizard always sets and the old form
  // never does. Running them on a five-product-form row would report
  // "no story, no materials" about a product that was never asked for
  // either, so the row stays as it was for those.
  const fromWizard = Boolean(product.productType);
  const type = artProductType(product.productType);
  const checks = fromWizard ? runArtProductChecks(checkableFromRow(product)) : [];

  return (
    <div className="border-b border-border py-3 last:border-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {product.photoUrls[0] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={product.photoUrls[0]} alt="" className="h-12 w-12 rounded-lg object-cover" />
          )}
          <div>
            <p className="text-sm font-semibold">
              {product.name}
              {product.oneOfOne && (
                <span className="text-flame-ink ml-2 text-[0.65rem] font-bold tracking-wide uppercase">
                  1 of 1
                </span>
              )}
            </p>
            <p className="text-xs text-muted">
              {formatCents(product.priceCents)}
              {product.variants.length > 1 ? " and up" : ""}
              {type ? ` · ${type.label}` : product.size ? ` · ${product.size}` : ""} ·{" "}
              {channelLabel(product)}
            </p>
            {/* Approving a size run creates one Square variation per size and
                sets its stock, so the counts are part of what's being
                approved, not an afterthought. */}
            {totalSizeStock(product.sizeStock) > 0 && (
              <p className="mt-1 text-xs text-muted">
                {ART_SIZES.filter((size) => (product.sizeStock[size] ?? 0) > 0)
                  .map((size) => `${size} ×${product.sizeStock[size]}`)
                  .join("  ·  ")}{" "}
                ({totalSizeStock(product.sizeStock)} total)
              </p>
            )}
            {/* Same reasoning for variants: one Square variation per line,
                each with its own price, SKU and stock. */}
            {product.variants.length > 0 && (
              <p className="mt-1 text-xs text-muted">
                {product.variants
                  .map((v) => `${v.label} ${formatCents(v.priceCents)} ×${v.quantity}`)
                  .join("  ·  ")}
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <form action={reviewArtProductAction}>
            <input type="hidden" name="productId" value={product.id} />
            <input type="hidden" name="decision" value="approved" />
            <button
              type="submit"
              className="rounded-full bg-tier-icon px-4 py-2 text-xs font-semibold tracking-wide text-foreground uppercase"
            >
              Approve
            </button>
          </form>
          <form action={reviewArtProductAction}>
            <input type="hidden" name="productId" value={product.id} />
            <input type="hidden" name="decision" value="declined" />
            <button
              type="submit"
              className="rounded-full border border-border-strong px-4 py-2 text-xs font-semibold tracking-wide text-muted uppercase hover:text-foreground"
            >
              Decline
            </button>
          </form>
        </div>
      </div>

      {fromWizard && (
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <ChecksList checks={checks} dense />
          <dl className="space-y-1 text-xs">
            {product.story && <Field label="Story" value={product.story} />}
            {product.materials && <Field label="Materials" value={product.materials} />}
            {product.care && <Field label="Care" value={product.care} />}
            {type?.fields.map((f) => {
              const value = product.typeFields?.[f.id];
              if (value === undefined || value === null || String(value).trim() === "") return null;
              return (
                <Field
                  key={f.id}
                  label={f.label}
                  value={`${value}${f.suffix ? ` ${f.suffix}` : ""}`}
                />
              );
            })}
            {product.sellsOnline && (
              <Field
                label="Parcel"
                value={
                  [
                    product.weightGrams ? `${product.weightGrams}g` : null,
                    product.packageCm
                      ? `${product.packageCm.l}×${product.packageCm.w}×${product.packageCm.h}cm`
                      : null,
                    product.processingDays ? `${product.processingDays} day lead` : null,
                    product.fragile ? "fragile" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Not given"
                }
              />
            )}
            <Field label="Sitewide sales" value={product.promosOptIn ? "Opted in" : "Full price only"} />
            {product.variants[0]?.sku && <Field label="SKU" value={product.variants[0].sku} />}
          </dl>
        </div>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** What approving this will actually put where. */
function channelLabel(product: { sellsOnline: boolean; sellsRetail: boolean; alsoRetailEvents: boolean }): string {
  // sells_online predates nothing — every pre-wizard row is online, and
  // mapProduct defaults it to true for exactly that reason.
  const retail = product.sellsRetail || product.alsoRetailEvents;
  if (product.sellsOnline && retail) return "Online + retail";
  if (retail) return "Retail and events only";
  return "Online store only";
}

function BatchCard({ batch }: { batch: PendingArtBatch }) {
  return (
    <div className="card-surface rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">{batch.accountName}</p>
          <p className="text-xs text-muted">{batch.accountEmail}</p>
        </div>
        {batch.products.length > 1 && (
          <div className="flex shrink-0 gap-2">
            <form action={reviewArtBatchAction}>
              <input type="hidden" name="batchId" value={batch.batchId} />
              <input type="hidden" name="decision" value="approved" />
              <button
                type="submit"
                className="rounded-full bg-tier-icon px-4 py-2 text-xs font-semibold tracking-wide text-foreground uppercase"
              >
                Approve all {batch.products.length}
              </button>
            </form>
            <form action={reviewArtBatchAction}>
              <input type="hidden" name="batchId" value={batch.batchId} />
              <input type="hidden" name="decision" value="declined" />
              <button
                type="submit"
                className="rounded-full border border-border-strong px-4 py-2 text-xs font-semibold tracking-wide text-muted uppercase hover:text-foreground"
              >
                Decline all
              </button>
            </form>
          </div>
        )}
      </div>

      <div className="mt-3">
        {batch.products.map((product) => (
          <ProductRow key={product.id} product={product} />
        ))}
      </div>
    </div>
  );
}

/**
 * One artist's ask about a product that's already live. Shows the current
 * value next to the proposed one, because "approve" here rewrites a real
 * Square listing and the difference is the whole decision.
 */
function RequestCard({ product }: { product: ArtProduct & { artistName: string } }) {
  const changes = product.pendingChanges ?? {};
  const isRemoval = product.pendingAction === "removal";

  return (
    <div className="card-surface rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">
            {product.name}
            <span className="ml-2 text-xs font-normal text-muted">{product.artistName}</span>
          </p>
          <p
            className={`mt-1 text-xs font-semibold tracking-wide uppercase ${
              isRemoval ? "text-flame-ink" : "text-muted"
            }`}
          >
            {isRemoval ? "Wants it taken down" : "Wants changes"}
          </p>
        </div>

        <div className="flex shrink-0 gap-2">
          <form action={reviewArtProductRequestAction}>
            <input type="hidden" name="productId" value={product.id} />
            <input type="hidden" name="decision" value="approved" />
            <button
              type="submit"
              className="bg-tier-icon text-foreground rounded-full px-4 py-2 text-xs font-semibold tracking-wide uppercase"
            >
              {isRemoval ? "Take it down" : "Apply changes"}
            </button>
          </form>
          <form action={reviewArtProductRequestAction}>
            <input type="hidden" name="productId" value={product.id} />
            <input type="hidden" name="decision" value="declined" />
            <button
              type="submit"
              className="rounded-full border border-border-strong px-4 py-2 text-xs font-semibold tracking-wide text-muted uppercase hover:text-foreground"
            >
              Decline
            </button>
          </form>
        </div>
      </div>

      {!isRemoval && (
        <dl className="mt-3 flex flex-col gap-1 border-t border-border pt-3 text-xs">
          {changes.name && (
            <div className="flex gap-2">
              <dt className="text-muted">Name</dt>
              <dd>
                <s className="text-muted">{product.name}</s> → {changes.name}
              </dd>
            </div>
          )}
          {changes.price_cents !== undefined && (
            <div className="flex gap-2">
              <dt className="text-muted">Price</dt>
              <dd>
                <s className="text-muted">{formatCents(product.priceCents)}</s> →{" "}
                {formatCents(changes.price_cents)}
              </dd>
            </div>
          )}
          {changes.size && (
            <div className="flex gap-2">
              <dt className="text-muted">Size</dt>
              <dd>
                <s className="text-muted">{product.size ?? "Default"}</s> → {changes.size}
              </dd>
            </div>
          )}
          {changes.description && (
            <div className="flex gap-2">
              <dt className="shrink-0 text-muted">Description</dt>
              <dd>{changes.description}</dd>
            </div>
          )}
          {changes.details && (
            <div className="flex gap-2">
              <dt className="shrink-0 text-muted">Details</dt>
              <dd>{changes.details}</dd>
            </div>
          )}
        </dl>
      )}

      {product.pendingNote && (
        <p className="mt-3 border-t border-border pt-3 text-xs text-muted">
          &ldquo;{product.pendingNote}&rdquo;
        </p>
      )}
    </div>
  );
}

export default function ArtAdminTab({
  batches,
  requests,
}: {
  batches: PendingArtBatch[];
  requests: (ArtProduct & { artistName: string })[];
}) {
  return (
    <div>
      <span className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">Art Admin</span>
      <h3 className="font-display mt-1 text-2xl">Product submissions</h3>
      <p className="mt-1 text-sm text-muted">
        Approving pushes a product straight into the Square Catalog — it shows in the online store
        immediately. For a piece that also sells in the shop, approving means{" "}
        <em>bring it in</em>: it is not stock until somebody has counted it through the door.
      </p>

      {/* The physical half of the job, which is a different screen
          because it is a different place: this one is a desk, that one
          is the counter with somebody holding four prints. */}
      <Link
        href="/portal/art-admin/intake"
        className="border-border-strong mt-4 inline-block rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase hover:border-flame-2/60"
      >
        Drop-off intake
      </Link>

      <div className="mt-6">
        {batches.length === 0 ? (
          <p className="rounded-xl border border-border px-5 py-4 text-sm text-muted">
            No pending product submissions.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {batches.map((batch) => (
              <BatchCard key={batch.batchId} batch={batch} />
            ))}
          </div>
        )}
      </div>

      <h3 className="font-display mt-10 text-2xl">Change &amp; removal requests</h3>
      <p className="mt-1 text-sm text-muted">
        Asked for by artists about products already live. Approving an edit rewrites the Square
        listing; approving a removal deletes it from the catalog — their sales history stays either
        way.
      </p>

      <div className="mt-6">
        {requests.length === 0 ? (
          <p className="rounded-xl border border-border px-5 py-4 text-sm text-muted">
            No open requests.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {requests.map((product) => (
              <RequestCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

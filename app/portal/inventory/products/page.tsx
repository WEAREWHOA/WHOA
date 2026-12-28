import Link from "next/link";
import type { Metadata } from "next";

import { text, type PortalSearchParams } from "@/components/portal/PortalNotices";
import { formatCents } from "@/lib/money";
import { requirePortalTab } from "@/lib/portalAccess";
import { listAllProducts, type ProductSummary } from "@/lib/productStore";

/**
 * The products we hold, and the way in to changing one.
 *
 * WHAT THIS SCREEN IS FOR, as against the INVENTORY tab next door: that
 * one is the stock book, a line per variation with a count beside it,
 * and it answers "how many". This one is the catalogue, a row per
 * product, and it answers "what is it, what does it cost, is it on the
 * site". They read the same tables from opposite ends.
 *
 * EVERYTHING IS LISTED, live or not. An editor that hides the inactive
 * products cannot turn one back on, which would make "live" a one-way
 * door.
 */

export const metadata: Metadata = {
  title: "Products · WHOA",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function ProductsPage(props: PageProps<"/portal/inventory/products">) {
  await requirePortalTab("inventory");

  const params = (await props.searchParams) as PortalSearchParams;
  const query = (text(params, "q") ?? "").trim();
  const error = text(params, "productError");

  let products: ProductSummary[] = [];
  let failure: string | null = null;
  try {
    products = await listAllProducts();
  } catch (err) {
    console.error("Couldn't list the products:", err);
    failure =
      err instanceof Error ? err.message : "Couldn't read the catalogue. Try again shortly.";
  }

  const needle = query.toLowerCase();
  const matches = needle
    ? products.filter(
        (p) =>
          p.name.toLowerCase().includes(needle) ||
          p.slug.includes(needle) ||
          p.id.toLowerCase() === needle ||
          (p.ownerCode ?? "").toLowerCase() === needle,
      )
    : products;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl tracking-wide">Products</h1>
          <p className="mt-1 text-sm text-muted">
            Our own catalogue. Everything here is ours to change, with no Square dashboard involved.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/portal/inventory/products/new" className="ba-btn">
            NEW PRODUCT
          </Link>
          <Link
            href="/portal/inventory"
            className="border-border-strong rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase"
          >
            Stock book
          </Link>
        </div>
      </div>

      {error && (
        <p className="border-flame-1/40 bg-flame-1/10 text-flame-ink rounded-lg border px-4 py-3 text-sm">
          {error}
        </p>
      )}

      {failure && (
        <div className="border-flame-1/40 bg-flame-1/10 text-flame-ink rounded-lg border px-4 py-3 text-sm">
          <p className="font-semibold">The catalogue would not load.</p>
          <p className="mt-1">{failure}</p>
        </div>
      )}

      {!failure && products.length === 0 && (
        <div className="card-surface rounded-2xl p-8">
          <h2 className="font-display text-lg tracking-wide">Nothing here yet</h2>
          <p className="mt-2 text-sm text-muted">
            Bring the catalogue over from Square on the{" "}
            <Link href="/portal/inventory" className="underline">
              inventory tab
            </Link>{" "}
            first. That fills this list with everything the shop already sells, keeping the web
            addresses they have now. After that, this is where products are made and changed.
          </p>
        </div>
      )}

      {products.length > 0 && (
        <>
          <form method="get" className="flex gap-2">
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Search by name, address, owner or id"
              className="flex-1 rounded-lg border border-border bg-transparent px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="border-border-strong rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase"
            >
              Search
            </button>
          </form>

          <p className="text-xs text-muted">
            {matches.length === products.length
              ? `${products.length} products`
              : `${matches.length} of ${products.length} products`}
          </p>

          <ul className="flex flex-col gap-2">
            {matches.map((product) => (
              <li key={product.id}>
                <Link
                  href={`/portal/inventory/products/${product.id}`}
                  className="card-surface flex items-center gap-4 rounded-xl p-3"
                >
                  {product.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.imageUrl}
                      alt=""
                      className="h-14 w-14 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-border text-[0.6rem] tracking-wide text-muted uppercase">
                      No photo
                    </span>
                  )}

                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{product.name}</span>
                    <span className="block truncate text-xs text-muted">
                      /shop/{product.slug}
                      {product.ownerCode ? ` · ${product.ownerCode}` : ""}
                    </span>
                  </span>

                  <span className="shrink-0 text-right text-xs">
                    <span className="block font-semibold">
                      {product.priceFromCents === null
                        ? "No price"
                        : formatCents(product.priceFromCents)}
                    </span>
                    <span className="block text-muted">
                      {product.variationCount}{" "}
                      {product.variationCount === 1 ? "option" : "options"}
                    </span>
                  </span>

                  <span className="flex w-24 shrink-0 flex-col items-end gap-1">
                    {!product.active && <Tag>Off</Tag>}
                    {product.active && !product.sellsOnline && <Tag>Shop only</Tag>}
                    {product.active && product.sellsOnline && !product.sellsRetail && (
                      <Tag>Online only</Tag>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          {matches.length === 0 && (
            <p className="rounded-lg border border-border px-4 py-3 text-sm text-muted">
              Nothing matches “{query}”.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full border border-border px-2 py-0.5 text-[0.6rem] font-semibold tracking-wide uppercase text-muted">
      {children}
    </span>
  );
}

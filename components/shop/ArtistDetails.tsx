import Link from "next/link";

import { artProductType } from "@/lib/artProductTypes";
import type { ArtProduct } from "@/lib/artCollective";

/**
 * What the artist told us, on the product page.
 *
 * Square has nowhere to keep any of this. Its catalogue holds a name, a
 * price and a description, so the story, the materials, the dimensions
 * and the edition number live in art_products and are joined back on
 * here by the Square item id, which IS the row's
 * square_catalog_object_id.
 *
 * ABSENT FOR EVERY OTHER PRODUCT. The join returns nothing for the rest
 * of the catalogue, this renders nothing, and the page is exactly as it
 * was. The rows that do have it are the ones that went through the
 * wizard, so a pre-wizard collective piece shows whatever of this it
 * has and nothing else.
 */
export default function ArtistDetails({
  product,
  artistName,
}: {
  product: ArtProduct;
  artistName?: string;
}) {
  const type = artProductType(product.productType);

  const specs: { label: string; value: string }[] = [];
  if (product.materials) specs.push({ label: "Materials", value: product.materials });
  for (const field of type?.fields ?? []) {
    const value = product.typeFields?.[field.id];
    if (value === undefined || value === null || String(value).trim() === "") continue;
    specs.push({ label: field.label, value: `${value}${field.suffix ? ` ${field.suffix}` : ""}` });
  }
  if (product.care) specs.push({ label: "Care", value: product.care });
  if (product.processingDays) {
    specs.push({
      label: "Made to order",
      value: `Posted within ${product.processingDays} day${product.processingDays === 1 ? "" : "s"}`,
    });
  }

  const hasStory = Boolean(product.story && product.story.trim());
  if (!hasStory && specs.length === 0 && !product.oneOfOne) return null;

  return (
    <section className="card-surface mt-10 rounded-2xl p-6 sm:p-8">
      <p className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">
        From the artist
      </p>

      <div className="mt-2 flex flex-wrap items-baseline gap-3">
        {artistName && <h2 className="font-display text-2xl tracking-wide">{artistName}</h2>}
        {product.oneOfOne && (
          <span className="border-flame-2/50 bg-flame-2/10 text-flame-ink rounded-full border px-3 py-1 text-[0.65rem] font-bold tracking-[0.15em] uppercase">
            One of one
          </span>
        )}
      </div>

      {hasStory && (
        <p className="mt-4 max-w-2xl whitespace-pre-line text-sm leading-relaxed">{product.story}</p>
      )}

      {specs.length > 0 && (
        <dl className="mt-6 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          {specs.map((spec) => (
            <div key={spec.label} className="flex gap-2 border-b border-border py-1.5 last:border-0">
              <dt className="shrink-0 text-muted">{spec.label}</dt>
              <dd className="ml-auto text-right">{spec.value}</dd>
            </div>
          ))}
        </dl>
      )}

      <p className="mt-6 text-xs text-muted">
        Part of the{" "}
        <Link href="/art-collective" className="text-flame-ink font-medium hover:underline">
          WHOA Art Collective
        </Link>
        . Made by somebody local, and sold with them keeping the larger share.
      </p>
    </section>
  );
}

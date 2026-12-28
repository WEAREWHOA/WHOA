import Link from "next/link";
import type { Metadata } from "next";

import ProductForm from "@/components/portal/products/ProductForm";
import { text, type PortalSearchParams } from "@/components/portal/PortalNotices";
import { requirePortalTab } from "@/lib/portalAccess";
import { getProductForEditing, listCategories } from "@/lib/productStore";
import { catalogueSource } from "@/lib/shopSettings";
import { getSquareLocationId } from "@/lib/square";
import type { ProductCategory } from "@/lib/types";

/**
 * One product, open for editing.
 *
 * Reads through getProductForEditing rather than lib/catalog.ts's
 * getProduct, which filters to active and online because the shop must
 * not serve a hidden product. Editing is the opposite requirement: the
 * products most in need of a change are the ones that are off.
 */

export const metadata: Metadata = {
  title: "Edit product · WHOA",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function EditProductPage(props: PageProps<"/portal/inventory/products/[id]">) {
  await requirePortalTab("inventory");

  const { id } = await props.params;
  const params = (await props.searchParams) as PortalSearchParams;

  const [product, categories, source] = await Promise.all([
    getProductForEditing(id, getSquareLocationId()),
    listCategories().catch((err): ProductCategory[] => {
      console.error("Couldn't list categories:", err);
      return [];
    }),
    catalogueSource().catch((err) => {
      console.error("Couldn't read the catalogue source:", err);
      return "ours" as const;
    }),
  ]);

  if (!product) {
    return (
      <div className="card-surface rounded-2xl p-8">
        <h1 className="font-display text-2xl tracking-wide">No such product</h1>
        <p className="mt-2 text-sm text-muted">
          It may have been removed, or the catalogue may not have been brought over from Square yet.
        </p>
        <Link
          href="/portal/inventory/products"
          className="btn-flame mt-6 inline-block rounded-full px-6 py-3 text-xs font-semibold tracking-wide uppercase"
        >
          All products
        </Link>
      </div>
    );
  }

  return (
    <ProductForm
      product={product}
      draftId={product.id}
      categories={categories}
      shopReadsSquare={source === "square"}
      saved={params.productSaved === "1"}
      created={params.created === "1"}
      variationRemoved={params.variationRemoved === "1"}
      categoryCreated={params.categoryCreated === "1"}
      error={text(params, "productError")}
      squareProblem={text(params, "squareProblem")}
    />
  );
}

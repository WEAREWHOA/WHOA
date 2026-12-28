import type { Metadata } from "next";

import ProductForm from "@/components/portal/products/ProductForm";
import { text, type PortalSearchParams } from "@/components/portal/PortalNotices";
import { requirePortalTab } from "@/lib/portalAccess";
import { listCategories, mintProductId } from "@/lib/productStore";
import { catalogueSource } from "@/lib/shopSettings";
import type { ProductCategory } from "@/lib/types";

/**
 * A product that does not exist yet.
 *
 * Its own route rather than /products/new being handled by the [id]
 * page: a static segment is clearer to read, and the two pages need
 * genuinely different data, since there is nothing to load here.
 *
 * THE ID IS MINTED NOW, not on save. Photos upload before the product
 * is saved, and they have to be filed under something; minting here
 * means the folder they land in is the product's own from the start,
 * rather than a provisional one that later has to be moved.
 */

export const metadata: Metadata = {
  title: "New product · WHOA",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function NewProductPage(props: PageProps<"/portal/inventory/products/new">) {
  await requirePortalTab("inventory");

  const params = (await props.searchParams) as PortalSearchParams;

  // Both fail soft, and separately. A category list that will not load
  // should not stop somebody creating a product, and the source only
  // drives a note.
  const [categories, source] = await Promise.all([
    listCategories().catch((err): ProductCategory[] => {
      console.error("Couldn't list categories:", err);
      return [];
    }),
    catalogueSource().catch((err) => {
      console.error("Couldn't read the catalogue source:", err);
      // Assume the shop is already on our catalogue, so a database
      // hiccup does not put a misleading warning in front of somebody
      // whose shop switched over weeks ago.
      return "ours" as const;
    }),
  ]);

  return (
    <ProductForm
      product={null}
      draftId={mintProductId()}
      categories={categories}
      shopReadsSquare={source === "square"}
      categoryCreated={params.categoryCreated === "1"}
      error={text(params, "productError")}
    />
  );
}

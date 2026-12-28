import type { Metadata } from "next";

import ProductForm from "@/components/portal/products/ProductForm";
import { text, type PortalSearchParams } from "@/components/portal/PortalNotices";
import { requirePortalTab } from "@/lib/portalAccess";
import { listCategories, mintProductId, productCount } from "@/lib/productStore";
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
  // should not stop somebody creating a product, and the count only
  // drives a warning.
  const [categories, held] = await Promise.all([
    listCategories().catch((err): ProductCategory[] => {
      console.error("Couldn't list categories:", err);
      return [];
    }),
    productCount().catch((err) => {
      console.error("Couldn't count the products:", err);
      // Reported as plenty, so a database hiccup does not put a
      // "run the import first" warning in front of somebody whose
      // catalogue is perfectly full.
      return Number.MAX_SAFE_INTEGER;
    }),
  ]);

  return (
    <ProductForm
      product={null}
      draftId={mintProductId()}
      categories={categories}
      productCount={held}
      categoryCreated={params.categoryCreated === "1"}
      error={text(params, "productError")}
    />
  );
}

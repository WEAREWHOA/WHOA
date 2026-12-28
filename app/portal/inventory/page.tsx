import InventoryTab from "@/components/dashboard/tabs/InventoryTab";
import { flag, text, type PortalSearchParams } from "@/components/portal/PortalNotices";
import { listStockLines, recentMovements } from "@/lib/inventoryAdmin";
import { filterStockLines, isStockFilter, summarise } from "@/lib/inventoryFilters";
import { stuckPushes } from "@/lib/channelSync";
import { codesForVariations } from "@/lib/productCodes";
import { getSquareLocationId } from "@/lib/square";
import { requirePortalTab } from "@/lib/portalAccess";
import { productCount } from "@/lib/productStore";
import {
  catalogueSource,
  checkoutLineItemStyle,
  squareCatalogPushOn,
} from "@/lib/shopSettings";

export default async function PortalInventoryPage(props: PageProps<"/portal/inventory">) {
  await requirePortalTab("inventory");
  const params = (await props.searchParams) as PortalSearchParams;
  const query = (text(params, "q") ?? "").trim();
  const filterParam = text(params, "filter");
  const filter = isStockFilter(filterParam) ? filterParam : "all";
  // One line's own ledger, when somebody has asked "why does this say
  // three". recentMovements has always taken a variation id; nothing
  // ever passed it one.
  const history = text(params, "history") ?? "";

  // Each half fails soft, and separately. A catalogue that will not
  // load should not also take away the ledger, which is the half
  // somebody is most likely here to read when a number looks wrong.
  const [lines, stuck] = await Promise.all([
    (async () => listStockLines(getSquareLocationId()))().catch((err) => {
      console.error("Couldn't list stock lines:", err);
      return [];
    }),
    // A push to TikTok that has given up retrying is invisible
    // everywhere else, and invisible means it is found by a customer
    // buying something we do not have.
    stuckPushes().catch((err) => {
      console.error("Couldn't check stuck pushes:", err);
      return [];
    }),
  ]);

  // Which catalogue the shop is on, and how much is in ours. Both
  // fail soft: the screen's job is the stock book, and a switch panel
  // that will not render should not take the counts with it.
  const [source, ourProducts, checkoutStyle, pushOn] = await Promise.all([
    catalogueSource().catch((err) => {
      console.error("Couldn't read the catalogue source:", err);
      return "square" as const;
    }),
    productCount().catch((err) => {
      console.error("Couldn't count our products:", err);
      return null;
    }),
    checkoutLineItemStyle().catch((err) => {
      console.error("Couldn't read the checkout style:", err);
      return "catalog" as const;
    }),
    squareCatalogPushOn().catch((err) => {
      console.error("Couldn't read the Square push setting:", err);
      // On, which is what keeps the shop floor working.
      return true;
    }),
  ]);

  const [movements, labelled] = await Promise.all([
    recentMovements(50, history || undefined).catch((err) => {
      console.error("Couldn't list stock movements:", err);
      return [];
    }),
    // Which lines already carry a tag, so a reprint is a deliberate act
    // rather than a guess. One query for the screen, not one per row.
    codesForVariations(lines.map((l) => l.variationId)).catch((err) => {
      console.error("Couldn't check which lines are labelled:", err);
      return new Map<string, { code: string; variantLabel: string | null; sku: string | null }>();
    }),
  ]);

  const labelledIds = new Set(labelled.keys());
  const matches = filterStockLines(lines, { query, filter, labelled: labelledIds });

  return (
    <InventoryTab
      lines={matches}
      total={lines.length}
      summary={summarise(lines, labelledIds)}
      labels={Object.fromEntries([...labelled].map(([id, l]) => [id, l.code]))}
      movements={movements}
      query={query}
      filter={filter}
      history={history}
      stuck={stuck}
      saved={flag(params, "stockSaved")}
      seeded={text(params, "stockSeeded")}
      error={text(params, "stockError")}
      catalogueSource={source}
      ourProductCount={ourProducts}
      checkoutStyle={checkoutStyle}
      squarePushOn={pushOn}
    />
  );
}

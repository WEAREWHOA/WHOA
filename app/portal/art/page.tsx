import ArtTab from "@/components/dashboard/tabs/ArtTab";
import PortalNotices, { flag, text, type PortalSearchParams } from "@/components/portal/PortalNotices";
import {
  canSubmitProducts,
  getArtInventory,
  getArtProfile,
  getArtStats,
  getProductsForAccount,
} from "@/lib/artCollective";
import DraftList from "@/components/artCollective/DraftList";
import { listDrafts, type DraftSummary } from "@/lib/artDrafts";
import { requirePortalTab } from "@/lib/portalAccess";

export default async function PortalArtPage(props: PageProps<"/portal/art">) {
  const { account } = await requirePortalTab("art");
  const params = (await props.searchParams) as PortalSearchParams;

  // No media here any more: the Art Collective media panel moved to
  // /portal/art/settings, with the profile. Both are set up rarely and
  // were crowding out the two things this tab is for, which are what
  // sold and what is in the queue.
  const [profile, stats, inventory, products, drafts] = await Promise.all([
    getArtProfile(account.code),
    getArtStats(account.code),
    getArtInventory(account.code),
    canSubmitProducts(account.permissions) ? getProductsForAccount(account.code) : Promise.resolve([]),
    // Fails soft and on its own. A draft list that will not load must
    // not take away the sales figures and the queue, which is what
    // most visits to this tab are for.
    canSubmitProducts(account.permissions)
      ? listDrafts(account.code).catch((err): DraftSummary[] => {
          console.error("Couldn't list drafts:", err);
          return [];
        })
      : Promise.resolve([] as DraftSummary[]),
  ]);

  return (
    <>
      <PortalNotices params={params} />
      <DraftList code={account.code} drafts={drafts} />
      <ArtTab
        code={account.code}
        hasArtAccess={account.permissions.art}
        profile={profile}
        stats={stats}
        inventory={inventory}
        products={products}
        productSubmitted={flag(params, "artProductSubmitted")}
        productError={text(params, "artProductError")}
        productErrorColumn={text(params, "artProductColumn")}
        photoError={flag(params, "artPhotoError")}
      />
    </>
  );
}

import ArtTab from "@/components/dashboard/tabs/ArtTab";
import PortalNotices, { flag, text, type PortalSearchParams } from "@/components/portal/PortalNotices";
import {
  canSubmitProducts,
  getArtInventory,
  getArtProfile,
  getArtStats,
  getProductsForAccount,
} from "@/lib/artCollective";
import { requirePortalTab } from "@/lib/portalAccess";

export default async function PortalArtPage(props: PageProps<"/portal/art">) {
  const { account } = await requirePortalTab("art");
  const params = (await props.searchParams) as PortalSearchParams;

  // No media here any more: the Art Collective media panel moved to
  // /portal/art/settings, with the profile. Both are set up rarely and
  // were crowding out the two things this tab is for, which are what
  // sold and what is in the queue.
  const [profile, stats, inventory, products] = await Promise.all([
    getArtProfile(account.code),
    getArtStats(account.code),
    getArtInventory(account.code),
    canSubmitProducts(account.permissions) ? getProductsForAccount(account.code) : Promise.resolve([]),
  ]);

  return (
    <>
      <PortalNotices params={params} />
      <ArtTab
        code={account.code}
        hasArtAccess={account.permissions.art}
        profile={profile}
        stats={stats}
        inventory={inventory}
        products={products}
        productSubmitted={flag(params, "artProductSubmitted")}
        productError={text(params, "artProductError")}
        photoError={flag(params, "artPhotoError")}
      />
    </>
  );
}

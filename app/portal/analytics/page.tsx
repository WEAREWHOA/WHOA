import AnalyticsTab from "@/components/dashboard/tabs/AnalyticsTab";
import SalesTaxNexus from "@/components/dashboard/SalesTaxNexus";
import { getJourneyMap } from "@/lib/journeys";
import { getAnalytics } from "@/lib/kpiReport";
import type { NexusRow } from "@/lib/nexus";
import { nexusReport } from "@/lib/nexusReport";
import { requirePortalTab } from "@/lib/portalAccess";

/**
 * The heaviest page in the portal, and the whole reason the dashboard
 * was split: this used to run on every portal visit for anyone holding
 * the permission, whatever they'd actually come to look at.
 */
export default async function PortalAnalyticsPage() {
  await requirePortalTab("analytics");
  const [snapshot, journey, nexus] = await Promise.all([
    getAnalytics(30),
    getJourneyMap(30),
    // Fails soft and on its own. It is a thing to notice rather than a
    // thing to act on today, and it should never be the reason the
    // numbers people actually came for will not load.
    nexusReport().catch((err): NexusRow[] => {
      console.error("Couldn't work out the sales tax nexus report:", err);
      return [];
    }),
  ]);
  return (
    <>
      <AnalyticsTab initial={snapshot} initialJourney={journey} />
      <SalesTaxNexus rows={nexus} />
    </>
  );
}

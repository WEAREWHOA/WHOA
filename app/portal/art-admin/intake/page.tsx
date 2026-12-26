import IntakeQueue from "@/components/artCollective/IntakeQueue";
import { getIntakeQueue } from "@/lib/artRetail";
import { requirePortalTab } from "@/lib/portalAccess";

/**
 * The intake queue.
 *
 * Its own route rather than another box on the ART ADMIN tab, because
 * it is a screen somebody keeps open at the counter while people come
 * and go with work, and that is a different job from reviewing a
 * submission at a desk. The review queue is unchanged and still lives
 * on the tab.
 *
 * Dynamic: it is a live queue, and a cached one would have staff
 * counting in something that was received ten minutes ago.
 */

export const dynamic = "force-dynamic";

export default async function IntakePage() {
  await requirePortalTab("art-admin");
  const pieces = await getIntakeQueue();
  return <IntakeQueue pieces={pieces} />;
}

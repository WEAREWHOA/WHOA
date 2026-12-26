import type { Metadata } from "next";

import PosDraftApp from "@/components/pos/draft/PosDraftApp";
import PosPinGate from "@/components/pos/PosPinGate";
import { buildDemoOrders, DEMO_DAY } from "@/lib/pos/demo";

export const metadata: Metadata = {
  title: "WHOA POS · draft",
  description: "A working draft of the WHOA register, running on showcase data.",
  // Staff-facing and full of pretend numbers. Not something a search
  // engine should be offering anybody.
  robots: { index: false, follow: false },
};

/**
 * The draft register.
 *
 * SEPARATE FROM /pos ON PURPOSE. That one is live, reads the real
 * Square catalog and takes real money, and it keeps working exactly as
 * it does today. This is the full build being designed next to it, on
 * data that cannot hurt anybody, so it can be opened from the footer
 * and clicked through by somebody deciding whether to back it.
 *
 * The day's trading is generated on the server so the first paint
 * already has a populated Transactions tab and Reports page: a
 * showcase that opens on an empty shop demonstrates nothing.
 */
export default async function PosDraftPage(props: PageProps<"/pos/draft">) {
  const seedOrders = buildDemoOrders(DEMO_DAY);

  // ?scan=<code> is how a tag scanned on a phone gets here: staff open
  // /q/<code>, the server sees they work a till, and sends them to the
  // register with the code in hand. The register resolves it itself,
  // the same way it resolves its own camera, so there is one path
  // through the lookup rather than two that can disagree.
  //
  // The register's OWN scanning never comes through here: it decodes
  // in-app and does not navigate. See components/pos/draft/ScanInput.tsx.
  const { scan } = await props.searchParams;
  const incomingScan = typeof scan === "string" ? scan : null;

  return (
    <PosPinGate>
      <PosDraftApp seedOrders={seedOrders} incomingScan={incomingScan} />
    </PosPinGate>
  );
}

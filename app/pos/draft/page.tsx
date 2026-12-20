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
export default function PosDraftPage() {
  const seedOrders = buildDemoOrders(DEMO_DAY);

  return (
    <PosPinGate>
      <PosDraftApp seedOrders={seedOrders} />
    </PosPinGate>
  );
}

import type { Metadata, Viewport } from "next";
import Link from "next/link";

import ScanViewer from "@/components/scan/ScanViewer";
import { SCAN, SCAN_WAITING } from "@/lib/scan";

/*
 * Imported plainly, and that is deliberate.
 *
 * This started as next/dynamic with ssr: false, which this version of
 * Next refuses in a Server Component: that option has to live inside
 * a Client Component. Wrapping it in one would work and is what the
 * guide suggests, but there is nothing here for it to buy.
 *
 * Three and the splat renderer are the better part of a megabyte
 * between them, and neither belongs in a bundle the shop or the
 * checkout can reach. They are already kept out of one: ScanViewer
 * imports both with await import() inside its effect, so they are
 * their own chunks fetched in the browser when this page runs, not
 * part of the server build and not part of the first load. The
 * component itself renders empty divs until that effect runs, so
 * prerendering it costs nothing and skipping it buys nothing.
 */

export const metadata: Metadata = {
  title: "WHOADEGA in 3D",
  description: "A scan of the shop, in a browser.",
  alternates: { canonical: "/whoadega3d" },
  robots: { index: false, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0d0d0e",
};

export default function Whoadega3dPage() {
  if (!SCAN) {
    return (
      <section className="scan-empty">
        <h1>{SCAN_WAITING.title}</h1>
        <p>{SCAN_WAITING.body}</p>
        <Link href="/whoadega">The shop, in two dimensions &rsaquo;</Link>
      </section>
    );
  }

  return <ScanViewer scan={SCAN} />;
}

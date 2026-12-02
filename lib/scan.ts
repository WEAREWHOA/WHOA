/**
 * The 3D scan of the WHOADEGA, when there is one.
 *
 * ─────────────────────────────────────────────────────────────────
 *  TO PUT A SCAN ON THE PAGE, POINT `SCAN` AT THE FILE. THAT IS ALL.
 * ─────────────────────────────────────────────────────────────────
 *
 * The page takes either kind, because which kind you end up with
 * depends on what the scanning app gives back and that is not worth
 * guessing at:
 *
 *   splat   a Gaussian splat, .ply or .splat or .ksplat, out of Luma
 *           or Polycam. Photoreal, and large: twenty to eighty
 *           megabytes is normal.
 *
 *   mesh    a textured mesh, .glb, out of Polycam or RealityScan.
 *           Five to twenty megabytes, loads faster, and holds up
 *           well on objects while walls can go soft.
 *
 * Files live in public/scan/. A .ksplat loads fastest of the splat
 * formats; the viewer's own README has the converter for it.
 */

export type ScanKind = "splat" | "mesh";

export interface Scan {
  kind: ScanKind;
  /** Served from public/, so "/scan/whatever.ply". */
  url: string;
  /** Said on the page while it loads, and under it afterwards. */
  label: string;
  /** Roughly, so the loading screen can promise a number. */
  megabytes: number;
  /** Where the camera starts, and what it looks at. */
  camera: { position: [number, number, number]; lookAt: [number, number, number] };
  /** Which way is up in the scan. Scans rarely agree about this. */
  up: [number, number, number];
  /**
   * True while this is a stand-in rather than the shop, so the page
   * can say so instead of quietly presenting a test object as the
   * WHOADEGA.
   */
  placeholder?: boolean;
}

/**
 * A built model of the shop rather than a capture of it.
 *
 * Modelled from the shop photos: the room is 4 m wide, 10 m deep and
 * 2.9 m to the ceiling, with the mural and the neon on the back wall,
 * the counter and the drinks cooler down the right, the display run
 * and the print wall down the left. It is accurate to the layout and
 * the palette; it is not photoreal and is not pretending to be.
 *
 * A real capture replaces this object wholesale: upload a slow
 * walk-through to Luma or Polycam, drop the export in public/scan/ and
 * point `url` at it, with `kind: "splat"` for a .ply and `"mesh"` for
 * a .glb. Nothing else on the page has to change.
 *
 * glTF is Y-up, so the shop's depth runs along −z: the door is at
 * z ≈ 0 and the mural wall at z ≈ −10.
 */
export const SCAN: Scan | null = {
  kind: "mesh",
  url: "/scan/whoadega.glb",
  label: "WHOADEGA, modelled",
  megabytes: 2,
  camera: { position: [0, 1.58, -0.6], lookAt: [0, 1.3, -5.6] },
  up: [0, 1, 0],
};

/** What to tell somebody who arrives before there is anything to show. */
export const SCAN_WAITING = {
  title: "No scan loaded yet",
  body:
    "This page renders a 3D scan of the shop. Upload a slow walk-through video to Luma or " +
    "Polycam, export the result, drop it in public/scan/ and point lib/scan.ts at it.",
} as const;

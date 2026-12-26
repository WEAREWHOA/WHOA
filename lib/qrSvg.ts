import "server-only";

import QRCode from "qrcode";

import { codeUrl } from "@/lib/artQr";
import { SITE_URL } from "@/lib/siteUrl";

/**
 * The square itself.
 *
 * SVG rather than a PNG because these are printed, and a label printed
 * from a raster at whatever size the sheet happens to be is a label a
 * phone struggles to read in shop lighting. An SVG is exact at any
 * size, and it goes in the HTML with no file to serve.
 *
 * ERROR CORRECTION AT M, not the default L and not H. A sticker on a
 * piece of art gets a thumbprint on it and a corner rubbed off, so some
 * redundancy is worth having; H spends a third of the square on it and
 * makes the pattern dense enough that a cheap printer closes the gaps.
 * M survives about 15% damage, which is a thumbprint.
 *
 * The margin is zero here and left to the layout. The standard quiet
 * zone still has to be there or nothing will read it, but as padding
 * around the SVG, where the label can also put the code underneath it
 * rather than inside the square's own whitespace.
 */
export async function qrSvg(code: string): Promise<string> {
  return QRCode.toString(codeUrl(code, SITE_URL), {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
    // Black on white, whatever the site's theme is. A label is ink on
    // paper and a themed QR code is an unreadable one.
    color: { dark: "#000000", light: "#ffffff" },
  });
}

export async function qrSvgs(codes: string[]): Promise<Record<string, string>> {
  const svgs = await Promise.all(codes.map((c) => qrSvg(c)));
  return Object.fromEntries(codes.map((c, i) => [c, svgs[i]]));
}

"use client";

import { useEffect, useState } from "react";

import { codeUrl } from "@/lib/artQr";

/**
 * A tag you can actually scan, on the Guide screen.
 *
 * The point of printing it here is that somebody reading the showcase
 * can hold a phone up to the monitor and watch the three outcomes for
 * themselves: the register's own camera rings it up without leaving
 * the ticket, and a phone camera opens /q/<code> and gets either the
 * register or the product page depending on who is signed in.
 *
 * LOADED ON DEMAND. `qrcode` is about 15KB and only this one screen
 * needs it, so it is imported when the Guide is opened rather than
 * shipped with the register. A till that takes longer to boot so a
 * help page can draw a square would be a bad trade.
 */
export default function DemoTag({ code, label }: { code: string; label: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const QRCode = (await import("qrcode")).default;
        const out = await QRCode.toString(codeUrl(code, window.location.origin), {
          type: "svg",
          margin: 1,
          errorCorrectionLevel: "M",
          color: { dark: "#000000", light: "#ffffff" },
        });
        if (live) setSvg(out);
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [code]);

  return (
    <div className="border-border-strong flex flex-wrap items-center gap-4 rounded-xl border p-4">
      <div className="h-32 w-32 shrink-0 rounded-lg bg-white p-2">
        {svg ? (
          // Built by the qrcode library from a code this app minted. No
          // user input reaches it.
          <div className="h-full w-full [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
        ) : (
          <p className="flex h-full items-center justify-center text-center text-[0.6rem] text-neutral-600">
            {failed ? "Could not draw the code" : "Drawing…"}
          </p>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{label}</p>
        <p className="mt-1 font-mono text-lg font-bold tracking-[0.2em]">{code}</p>
        <p className="mt-2 text-xs text-muted">
          Scan it with the Register&apos;s Camera button and it goes on the ticket, with no page
          change. Scan it with your phone and it opens the shop page for it, because you are not
          signed in as somebody who works a till.
        </p>
      </div>
    </div>
  );
}

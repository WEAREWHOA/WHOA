"use client";

import jsQR from "jsqr";
import { useCallback, useEffect, useRef, useState } from "react";

import type { ScanFeedback } from "@/lib/pos/scan";

/**
 * How the register reads a tag.
 *
 * NOTHING HERE NAVIGATES. That is the requirement this component
 * exists to meet: a cashier scanning a QR tag mid-sale must not be
 * taken to a product page, must not open a tab, and must not lose the
 * ticket they are building. The camera hands over a string, the string
 * is resolved against the catalogue, and a line appears on the ticket.
 * The /q/<code> URL printed on that same tag is never followed.
 *
 * THREE WAYS IN, because a shop has all three:
 *
 *   A hardware scanner    A wedge scanner is a keyboard. It types the
 *                         code and presses Enter. Nothing needs to be
 *                         tapped first, which is the whole point of
 *                         owning one, so this listens at the window
 *                         rather than in a focused box.
 *
 *   The device's camera   A tap starts it, jsQR decodes frames
 *                         on-device, and it stops when it finds
 *                         something or when the cashier stops it. No
 *                         frame leaves the device.
 *
 *   Typed by hand         Eight characters off a sticker, for when the
 *                         sticker is scuffed or the camera will not
 *                         focus. Always available: a till that can only
 *                         be used by a working scanner is a till that
 *                         stops when the scanner does.
 *
 * jsQR rather than BarcodeDetector: Safari still does not have the
 * platform API, and a register that works on an iPad is not optional
 * for this shop. The door scanner made the same call, for the same
 * reason (components/rsvpAdmin/TicketScanner.tsx).
 */

/** Long enough to read, short enough not to hold up the next scan. */
const FLASH_MS = 2200;

/**
 * A wedge scanner types fast. Anything slower than this between
 * characters is a person at a keyboard, and a person typing into the
 * register is not scanning: they are using the keypad, the search box,
 * or a quantity field, and their keystrokes must not be collected into
 * a phantom scan.
 */
const WEDGE_GAP_MS = 60;

export default function ScanInput({
  onScan,
  feedback,
  compact = false,
}: {
  /** Handed the raw string. Resolving it is lib/pos/scan.ts's job. */
  onScan: (text: string) => void;
  /** What the register made of the last scan, for the flash. */
  feedback: ScanFeedback | null;
  compact?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const busyRef = useRef(false);
  const lastTextRef = useRef("");

  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  /**
   * The flash that has already had its time on screen.
   *
   * Recorded rather than mirroring the current one into state: the
   * flash IS the prop, and copying a prop into state on every change
   * means a second render for something that was already known. All
   * the timer does is mark this one as read, and what is shown is then
   * derived.
   */
  const [cleared, setCleared] = useState<ScanFeedback | null>(null);

  // Cleared on a timer here rather than by the parent, which would have
  // to know how long a cashier needs to read it.
  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setCleared(feedback), FLASH_MS);
    return () => window.clearTimeout(t);
  }, [feedback]);

  const shown = feedback && feedback !== cleared ? feedback : null;

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOn(false);
  }, []);

  // A page that quietly holds a camera open is a battery problem and a
  // trust problem. Whatever happens, it stops.
  useEffect(() => stop, [stop]);

  const handle = useCallback(
    (text: string) => {
      busyRef.current = true;
      onScan(text);
      window.setTimeout(() => {
        busyRef.current = false;
        lastTextRef.current = "";
      }, FLASH_MS);
    },
    [onScan],
  );

  // --- the hardware scanner ------------------------------------------
  //
  // Collected at the window so nothing has to be focused first. Guarded
  // three ways: a keystroke that lands in a text field is the cashier
  // typing, a gap longer than a scanner's own speed starts the buffer
  // over, and only a buffer long enough to be a code is submitted on
  // Enter.
  useEffect(() => {
    let buffer = "";
    let last = 0;

    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return;

      const at = Date.now();
      if (at - last > WEDGE_GAP_MS) buffer = "";
      last = at;

      if (e.key === "Enter") {
        const text = buffer;
        buffer = "";
        if (text.length >= 6) {
          e.preventDefault();
          handle(text);
        }
        return;
      }
      if (e.key.length === 1) buffer += e.key;
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handle]);

  // --- the camera -------------------------------------------------------

  const start = useCallback(async () => {
    setCameraError(null);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        window.isSecureContext === false
          ? "The camera needs a secure (https) connection. Type the code instead."
          : "This browser will not give us a camera. Type the code instead.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      // iOS will not play an inline video without both of these.
      video.setAttribute("playsinline", "true");
      video.muted = true;
      await video.play();
      setCameraOn(true);

      const tick = () => {
        rafRef.current = requestAnimationFrame(tick);

        const canvas = canvasRef.current;
        if (!canvas || !video.videoWidth || busyRef.current) return;

        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const found = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: "dontInvert" });
        // Same guard as the door: one tag held in frame would otherwise
        // be read every animation frame and ring up thirty times.
        if (!found?.data || found.data === lastTextRef.current) return;

        lastTextRef.current = found.data;
        handle(found.data);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      setCameraError(
        name === "NotAllowedError"
          ? "Camera permission was denied. Allow it in the browser settings, or type the code."
          : "Could not open the camera. Type the code instead.",
      );
      stop();
    }
  }, [handle, stop]);

  function submitTyped(e: React.FormEvent) {
    e.preventDefault();
    const text = typed.trim();
    if (!text) return;
    setTyped("");
    handle(text);
  }

  return (
    <div className="rounded-xl border border-border-strong bg-surface-raised p-3">
      <div className="flex flex-wrap items-center gap-2">
        <form onSubmit={submitTyped} className="flex min-w-[12rem] flex-1 items-center gap-2">
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Scan or type a tag"
            aria-label="Scan or type a tag, SKU or barcode"
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 font-mono text-sm tracking-wider uppercase outline-none focus:border-flame-2"
          />
          <button
            type="submit"
            className="rounded-lg border border-border-strong px-3 py-2 text-xs font-semibold tracking-wide uppercase"
          >
            Add
          </button>
        </form>
        <button
          type="button"
          onClick={cameraOn ? stop : start}
          className={
            cameraOn
              ? "rounded-lg border border-border-strong px-3 py-2 text-xs font-semibold tracking-wide uppercase text-muted"
              : "btn-flame rounded-lg px-3 py-2 text-xs font-semibold tracking-wide uppercase"
          }
        >
          {cameraOn ? "Stop camera" : "Camera"}
        </button>
      </div>

      {shown && (
        <p
          className={`mt-2 rounded-lg border px-3 py-2 text-sm ${
            shown.tone === "ok"
              ? "border-tier-icon bg-tier-icon/15 text-ok-ink"
              : "border-flame-1 bg-flame-1/15 text-flame-ink"
          }`}
        >
          {shown.text}
        </p>
      )}

      {cameraError && (
        <p className="border-flame-1/40 bg-flame-1/10 text-flame-ink mt-2 rounded-lg border px-3 py-2 text-xs">
          {cameraError}
        </p>
      )}

      <div className={`mt-2 overflow-hidden rounded-lg bg-black ${cameraOn ? "" : "hidden"}`}>
        <video
          ref={videoRef}
          className={`w-full object-cover ${compact ? "aspect-[16/9]" : "aspect-[4/3]"}`}
          playsInline
          muted
        />
      </div>
      <canvas ref={canvasRef} className="hidden" />

      {!cameraOn && !cameraError && (
        <p className="mt-2 text-xs text-muted">
          A hardware scanner works with nothing focused. Scanning never leaves this screen.
        </p>
      )}
    </div>
  );
}

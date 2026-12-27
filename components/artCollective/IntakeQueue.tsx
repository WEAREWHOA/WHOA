"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  approveDropOffAction,
  declineRetailAction,
  receiveAction,
  shelveAction,
  tagAction,
  withdrawAction,
  type IntakeResult,
} from "@/app/portal/art-admin/actions";
import { STAFF_LABEL, queueRank, type RetailState } from "@/lib/artRetailFlow";
import type { RetailPiece } from "@/lib/artRetail";
import { formatCents } from "@/lib/money";

/**
 * The counter's screen.
 *
 * WHAT THIS IS FOR. An artist walks in with four prints. Somebody has
 * to agree to take them, count them, label them and put them out, and
 * each of those is a different thing to write down. This is the one
 * screen that does all four, in the order they happen, so nobody has to
 * know which tab records what.
 *
 * ONE ACTION PER CARD, AND IT IS THE NEXT ONE. A piece waiting on a
 * decision shows Approve and Decline. A piece that has been approved
 * shows a count and "take it in". It never shows all of them at once:
 * the flow in lib/artRetailFlow.ts already knows what may follow what,
 * and a screen that offers "put it on the shelf" for something nobody
 * has received is a screen that gets pressed by mistake on a busy
 * afternoon.
 *
 * IT DOES NOT NAVIGATE. Staff keep this open while people come and go,
 * so every action updates in place: see components/portal/MediaManager.tsx
 * for the same decision, made after the events tab spent a month
 * bouncing people to the wrong tab after every upload.
 */

const GROUPS: { state: RetailState; blurb: string }[] = [
  { state: "SUBMITTED", blurb: "Waiting on yes or no. Approving means bring it in, not that it is in." },
  { state: "APPROVED", blurb: "Agreed, not here yet. Count it in when it arrives." },
  { state: "RECEIVED", blurb: "In the building and counted. Needs its labels." },
  { state: "TAGGED", blurb: "Labelled. Put it out and say where it went." },
];

export default function IntakeQueue({ pieces }: { pieces: RetailPiece[] }) {
  const [result, setResult] = useState<IntakeResult | null>(null);
  const [labels, setLabels] = useState<string[]>([]);

  const sorted = [...pieces].sort(
    (a, b) => queueRank(a.state) - queueRank(b.state) || a.createdAt.localeCompare(b.createdAt),
  );

  function report(r: IntakeResult) {
    setResult(r);
    if (r.labels && r.labels.length > 0) setLabels(r.labels.map((l) => l.code));
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl tracking-wide">Intake</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Consignment pieces, from the artist asking to the shelf. Online listings are not here:
          they go live when they are approved and nothing physical happens.
        </p>
      </div>

      {result && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            result.ok
              ? "border-tier-icon bg-tier-icon/15 text-ok-ink"
              : "border-flame-1 bg-flame-1/15 text-flame-ink"
          }`}
          role="status"
        >
          <p>{result.message}</p>
          {labels.length > 0 && (
            <Link
              href={`/portal/labels?codes=${labels.join(",")}&back=/portal/art-admin/intake`}
              className="btn-flame mt-3 inline-block rounded-full px-5 py-2 text-xs font-semibold tracking-wide uppercase"
            >
              Print {labels.length === 1 ? "the label" : `${labels.length} labels`}
            </Link>
          )}
        </div>
      )}

      {sorted.length === 0 && (
        <p className="card-surface rounded-2xl p-8 text-sm text-muted">
          Nothing waiting. When an artist submits a piece for the shop it appears here.
        </p>
      )}

      {GROUPS.map((group) => {
        const inGroup = sorted.filter((p) => p.state === group.state);
        if (inGroup.length === 0) return null;
        return (
          <section key={group.state}>
            <h2 className="font-display text-xl tracking-wide">
              {STAFF_LABEL[group.state]}{" "}
              <span className="text-muted">({inGroup.length})</span>
            </h2>
            <p className="mt-1 text-xs text-muted">{group.blurb}</p>
            <div className="mt-4 space-y-4">
              {inGroup.map((piece) => (
                <PieceCard key={piece.id} piece={piece} onResult={report} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function PieceCard({
  piece,
  onResult,
}: {
  piece: RetailPiece;
  onResult: (r: IntakeResult) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState("");
  // Pre-filled with what was listed, because most of the time that is
  // what turns up and retyping it is a tax on the common case.
  const [units, setUnits] = useState(
    String(piece.variants.reduce((n, v) => n + v.quantity, 0) || 1),
  );
  const [shelf, setShelf] = useState("");

  function run(fn: () => Promise<IntakeResult>) {
    startTransition(async () => {
      const r = await fn();
      onResult(r);
      // The server actions revalidate the path; this is what makes this
      // component see it without a navigation.
      if (r.ok) router.refresh();
    });
  }

  const totalListed = piece.variants.reduce((n, v) => n + v.quantity, 0);

  return (
    <article className="card-surface rounded-2xl p-5">
      <div className="flex flex-wrap items-start gap-4">
        {/* A staff thumbnail off Supabase storage, not a page image:
            it is 80px, behind a login, and never in anybody's LCP. */}
        {piece.photoUrls[0] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={piece.photoUrls[0]}
            alt=""
            className="h-20 w-20 shrink-0 rounded-lg object-cover"
          />
        )}
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg tracking-wide">{piece.name}</h3>
          <p className="text-xs text-muted">
            {piece.ambassadorCode} · listed {new Date(piece.createdAt).toLocaleDateString()}
            {piece.sellsOnline ? " · also online" : " · shop only"}
          </p>
          <p className="mt-1 text-sm">
            {piece.variants.length > 0
              ? piece.variants
                  .map((v) => `${v.label} ×${v.quantity} ${formatCents(v.priceCents)}`)
                  .join(" · ")
              : formatCents(piece.priceCents)}
          </p>
          {piece.unitsReceived !== null && (
            <p className="mt-1 text-xs text-muted">
              {piece.unitsReceived} counted in
              {piece.unitsReceived !== totalListed && totalListed > 0
                ? ` (${totalListed} were listed)`
                : ""}
              {piece.receivedBy ? ` by ${piece.receivedBy}` : ""}
            </p>
          )}
          {piece.shelfLocation && (
            <p className="mt-1 text-xs text-muted">On the floor: {piece.shelfLocation}</p>
          )}
          {piece.note && <p className="mt-2 text-xs text-muted italic">“{piece.note}”</p>}
        </div>
      </div>

      <div className="mt-4 border-t border-border pt-4">
        {piece.state === "SUBMITTED" && (
          <div className="space-y-3">
            <NoteField value={note} onChange={setNote} placeholder="Anything to tell the artist" />
            <div className="flex flex-wrap gap-2">
              <Act busy={pending} onClick={() => run(() => approveDropOffAction(piece.id, note))}>
                Approve, bring it in
              </Act>
              <Act
                busy={pending}
                tone="quiet"
                onClick={() => run(() => declineRetailAction(piece.id, note))}
              >
                Decline
              </Act>
            </div>
          </div>
        )}

        {piece.state === "APPROVED" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs text-muted">
                How many arrived
                <input
                  type="number"
                  min="0"
                  value={units}
                  onChange={(e) => setUnits(e.target.value)}
                  className="border-border-strong bg-surface-raised mt-1 w-28 rounded-lg border px-3 py-2 text-sm outline-none focus:border-flame-2"
                />
              </label>
              <Act
                busy={pending}
                onClick={() =>
                  run(() => receiveAction(piece.id, Number.parseInt(units, 10) || 0, note))
                }
              >
                Take it in
              </Act>
              <Act
                busy={pending}
                tone="quiet"
                onClick={() => run(() => withdrawAction(piece.id, note))}
              >
                Artist pulled out
              </Act>
            </div>
            <NoteField value={note} onChange={setNote} placeholder="Condition, where it came in" />
          </div>
        )}

        {piece.state === "RECEIVED" && (
          <div className="flex flex-wrap gap-2">
            <Act busy={pending} onClick={() => run(() => tagAction(piece.id))}>
              Tag it {piece.variants.length > 1 ? `(${piece.variants.length} labels)` : ""}
            </Act>
          </div>
        )}

        {piece.state === "TAGGED" && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs text-muted">
              Where it went
              <input
                type="text"
                value={shelf}
                onChange={(e) => setShelf(e.target.value)}
                placeholder="Front window, left"
                className="border-border-strong bg-surface-raised mt-1 w-56 rounded-lg border px-3 py-2 text-sm outline-none focus:border-flame-2"
              />
            </label>
            <Act busy={pending} onClick={() => run(() => shelveAction(piece.id, shelf))}>
              Put it out
            </Act>
            <Act busy={pending} tone="quiet" onClick={() => run(() => tagAction(piece.id))}>
              Reprint labels
            </Act>
          </div>
        )}
      </div>
    </article>
  );
}

function NoteField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="block text-xs text-muted">
      Note <span className="text-muted">(optional)</span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="border-border-strong bg-surface-raised mt-1 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-flame-2"
      />
    </label>
  );
}

function Act({
  children,
  onClick,
  busy,
  tone = "loud",
}: {
  children: React.ReactNode;
  onClick: () => void;
  busy: boolean;
  tone?: "loud" | "quiet";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={
        tone === "loud"
          ? "btn-flame rounded-full px-5 py-2.5 text-xs font-semibold tracking-wide uppercase disabled:opacity-60"
          : "border-border-strong rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide text-muted uppercase hover:text-foreground disabled:opacity-60"
      }
    >
      {busy ? "Working…" : children}
    </button>
  );
}

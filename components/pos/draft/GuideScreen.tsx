"use client";

import { DEMO_CODE_FOR_VARIATION, DEMO_LOCATION } from "@/lib/pos/demo";
import DemoTag from "./DemoTag";
import type { PosDraft } from "./usePosDraft";

/**
 * What this is, what is real, and what is not.
 *
 * A showcase that does not say which parts are pretend is a demo that
 * gets believed and then disappoints. This screen is here so nobody
 * has to guess: the arithmetic is the real thing, the card reader and
 * the catalog are not, and the line between them is stated rather
 * than implied.
 */
export default function GuideScreen({ pos }: { pos: PosDraft }) {
  // A real one from the showcase shop, so the square on screen scans to
  // something this register can actually ring up. The painting, because
  // a one-of-one is the case consignment tagging exists for.
  const demoTag = (() => {
    const item = pos.items.find((i) => i.id === "art-lowtide") ?? pos.items[0];
    const variation = item.variations[0];
    return {
      code: DEMO_CODE_FOR_VARIATION.get(variation.id) ?? "",
      label: `${item.name}${variation.name === "Regular" ? "" : ` · ${variation.name}`}`,
    };
  })();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto w-full max-w-2xl">
        <h2 className="font-display text-2xl tracking-wide">What you are looking at</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          A working draft of the WHOA register, running on made-up data so it can live on a public
          page. Everything on screen is computed by the real engine, against a pretend shop.
        </p>

        <Section title="Try it in this order">
          <Step n={1} title="Ring something up">
            Tap items on the Register. A tee asks for a size; a sticker goes straight in. The
            Custom key rings up anything not in the catalog.
          </Step>
          <Step n={2} title="Put a discount on it">
            Discount, then Staff 20% or $5 off. Watch the tax recalculate: an order discount is
            apportioned across the lines and tax comes off the discounted amount, which is the
            part most tills get wrong.
          </Step>
          <Step n={3} title="Pay with two things">
            Charge, then Card for part of it, then Cash for the rest. The balance tracks down and
            the change due is worked out with the notes to hand back.
          </Step>
          <Step n={4} title="Refund half of it">
            Transactions, open the sale, pick one of two items and refund it. The money goes back
            to the card and cash in the same proportion it arrived, and the tax comes back with it.
          </Step>
          <Step n={5} title="Check the books">
            Reports shows the day. Drawer shows whether the cash balances, with a count sheet that
            hides the expected figure until you close.
          </Step>
        </Section>

        <Section title="Scanning a tag">
          <p className="text-sm leading-relaxed text-muted">
            Every tagged piece in the WHOADEGA carries one QR code, and what it does depends
            entirely on who reads it. Not three codes: one code, read three ways.
          </p>
          <ol className="mt-3 space-y-2 text-sm text-muted">
            <li>
              <span className="font-semibold text-foreground">This register reads it itself.</span>{" "}
              The Camera button on the Register decodes it on the device and puts the line on the
              ticket. Nothing opens, nothing navigates, and the sale in progress is untouched. A
              hardware scanner does the same with nothing focused: it types the code and presses
              Enter.
            </li>
            <li>
              <span className="font-semibold text-foreground">Staff scan it with a phone.</span> A
              phone camera always opens the link, so something has to open: the link goes to the
              register with the item already on the ticket.
            </li>
            <li>
              <span className="font-semibold text-foreground">A shopper scans it.</span> The same
              link gives them the product page for that piece.
            </li>
          </ol>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            The one thing that is not possible, said plainly: a code printed on paper cannot know
            who is pointing a camera at it before something opens. So the split is in the two
            readers, not in the code. The till decodes it without following the link; for everybody
            else the server decides what the link means at the moment it is opened.
          </p>
          <div className="mt-4">
            <DemoTag code={demoTag.code} label={demoTag.label} />
          </div>
        </Section>

        <Section title="What is real here">
          <Fact label="The arithmetic">
            Order of operations, apportionment, tax, split tender, change, partial refunds and the
            drawer reconciliation are production code, in <Code>lib/pos</Code>. They are covered by
            a test suite that includes a fuzz run over hundreds of random baskets asserting that
            every total reconciles to the cent.
          </Fact>
          <Fact label="The data model">
            Shaped to Square&rsquo;s own: the same order, line item, tender and inventory types,
            the same enum names. Moving this onto real Square calls is a change of data source,
            not a rewrite.
          </Fact>
          <Fact label="Awkward money">
            A $10 discount across three $9.99 items. Two 50% discounts that take 75%, not 100%. A
            $20 discount on a $15 basket. Tax-inclusive pricing. Three partial refunds of an
            odd-priced line. All handled, all tested.
          </Fact>
        </Section>

        <Section title="What is not">
          <Fact label="The card reader">
            Tapping Card waits a moment and approves. The real one sends a Terminal checkout to a
            Square reader, or uses the Web Payments SDK on a tablet. Nothing else on the payment
            screen changes.
          </Fact>
          <Fact label="The catalog">
            {pos.items.length} made-up items at WHOA&rsquo;s real prices. The live register already
            reads the actual Square catalog; this one cannot, because a public page has no
            credentials and should not.
          </Fact>
          <Fact label="Anything that persists">
            Sales, refunds and the drawer live in the page. Reload and the day starts again.
          </Fact>
          <Fact label="Hardware, staff and loyalty">
            Receipt printers, cash-drawer kick, per-cashier PINs and clock-in, loyalty points and
            gift-card balances are modelled in the types but not wired to anything.
          </Fact>
        </Section>

        <Section title="What it would take to make it real">
          <Fact label="1. Point it at Square">
            Swap <Code>lib/pos/demo.ts</Code> for the catalog, and write completed sales through
            the Orders and Payments APIs. The pricing engine stays exactly as it is, and
            Square&rsquo;s own calculate endpoint can be used to check it agrees.
          </Fact>
          <Fact label="2. Pair a reader">
            Device codes and Terminal checkouts, so the card leg is a real tap.
          </Fact>
          <Fact label="3. Give the staff accounts">
            Per-person PINs instead of one shared code, which is what makes the by-cashier report
            and the manager approvals mean anything.
          </Fact>
          <Fact label="4. Decide about offline">
            A market stall with no signal is the hard case, and it is a real decision rather than
            a feature: queued payments can be declined later.
          </Fact>
        </Section>

        <p className="border-border mt-8 border-t pt-4 text-xs text-muted">
          {DEMO_LOCATION} · the existing live register is at <Code>/pos</Code> and is untouched by
          this draft.
        </p>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <h3 className="font-display text-lg tracking-wide">{title}</h3>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="card-surface flex gap-3 rounded-xl p-4">
      <span className="bg-flame-2/15 text-flame-ink flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold">
        {n}
      </span>
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">{children}</p>
      </div>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-border-strong rounded-xl border p-4">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">{label}</p>
      <p className="mt-1 text-sm leading-relaxed">{children}</p>
    </div>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return <code className="font-mono-code bg-surface-raised rounded px-1 py-0.5 text-xs">{children}</code>;
}

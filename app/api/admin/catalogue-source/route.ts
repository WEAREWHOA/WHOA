import { NextResponse } from "next/server";

import { requirePortal } from "@/lib/portalAccess";
import { productCount } from "@/lib/productStore";
import { catalogueSource, setCatalogueSource } from "@/lib/shopSettings";

/**
 * Switch the shop between Square's catalogue and ours.
 *
 * THE CUTOVER, AS A DELIBERATE ACT. It used to be inferred: our tables
 * empty meant read Square, any rows at all meant read ours. That was
 * fine when the only thing that could put rows there was the import,
 * and became a trap the moment the portal could create a product,
 * because one product made before the import would flip the whole shop
 * onto a catalogue holding that one product.
 *
 * So somebody decides. They run the import, look at what it found, and
 * press this. And it goes both ways, because the useful half of a
 * switch is being able to put it back: if the cutover looks wrong, the
 * shop returns to Square in one press rather than one deploy.
 *
 * GET says where things stand, which the button needs to render
 * honestly rather than guessing.
 */

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const access = await requirePortal();
  if (!access.can.inventory) {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }

  const [source, held] = await Promise.all([
    catalogueSource(),
    productCount().catch(() => null),
  ]);
  return NextResponse.json({ source, products: held });
}

export async function POST(req: Request): Promise<NextResponse> {
  const access = await requirePortal();
  if (!access.can.inventory) {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }

  let body: { source?: string };
  try {
    body = (await req.json()) as { source?: string };
  } catch {
    return NextResponse.json({ error: "Couldn't read that request." }, { status: 400 });
  }

  const source = body.source;
  if (source !== "ours" && source !== "square") {
    return NextResponse.json({ error: "Choose either our catalogue or Square's." }, { status: 400 });
  }

  // ── REFUSE TO SWITCH ONTO AN EMPTY CATALOGUE ────────────────────
  //
  // The one mistake this screen can make that takes the shop down, so
  // it is checked here rather than trusted to the person. Switching
  // back to Square is never refused: that direction is the recovery.
  if (source === "ours") {
    let held: number;
    try {
      held = await productCount();
    } catch (err) {
      console.error("Couldn't count the catalogue before switching:", err);
      return NextResponse.json(
        { error: "Couldn't read our catalogue, so the shop has not been switched over." },
        { status: 503 },
      );
    }

    if (held === 0) {
      return NextResponse.json(
        {
          error:
            "Our catalogue is empty, so switching would leave the shop with nothing in it. Run " +
            "the import first.",
        },
        { status: 409 },
      );
    }
  }

  try {
    await setCatalogueSource(source, access.account.code);
  } catch (err) {
    console.error("Couldn't switch the catalogue source:", err);
    return NextResponse.json({ error: "Couldn't save that. Nothing changed." }, { status: 500 });
  }

  console.warn(`Catalogue source switched to "${source}" by ${access.account.code}.`);
  return NextResponse.json({ ok: true, source });
}

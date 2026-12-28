import { NextResponse } from "next/server";

import { requirePortal } from "@/lib/portalAccess";
import { setSquareCatalogPush, squareCatalogPushOn } from "@/lib/shopSettings";

/**
 * Whether our products are still sent out to Square.
 *
 * THE LAST SWITCH. With it off, Square receives payments and nothing
 * else: it holds no catalogue the shop depends on, writes no stock,
 * and is told about no product. Everything the shop sells, counts and
 * prices lives here.
 *
 * It is on by default and stays on while a Square Terminal is on the
 * shop floor, because a Terminal cannot ring up something it has
 * never heard of.
 *
 * TURNING IT OFF LEAVES WHAT IS ALREADY THERE. Square keeps the items
 * it has, so the till goes on working with everything pushed so far
 * and stops hearing about anything new. That is the right failure for
 * a switch somebody might flip to see what happens: nothing breaks at
 * the counter, it just stops keeping up.
 */

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const access = await requirePortal();
  if (!access.can.inventory) {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }
  return NextResponse.json({ on: await squareCatalogPushOn() });
}

export async function POST(req: Request): Promise<NextResponse> {
  const access = await requirePortal();
  if (!access.can.inventory) {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }

  let body: { on?: unknown };
  try {
    body = (await req.json()) as { on?: unknown };
  } catch {
    return NextResponse.json({ error: "Couldn't read that request." }, { status: 400 });
  }

  if (typeof body.on !== "boolean") {
    return NextResponse.json({ error: "Say whether it should be on or off." }, { status: 400 });
  }

  try {
    await setSquareCatalogPush(body.on, access.account.code);
  } catch (err) {
    console.error("Couldn't change the Square push setting:", err);
    return NextResponse.json({ error: "Couldn't save that. Nothing changed." }, { status: 500 });
  }

  console.warn(
    `Square catalogue push turned ${body.on ? "on" : "off"} by ${access.account.code}.`,
  );
  return NextResponse.json({ ok: true, on: body.on });
}

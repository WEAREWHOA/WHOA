"use server";

import { redirect } from "next/navigation";

import { requirePortal } from "@/lib/portalAccess";
import { markPrinted } from "@/lib/productCodes";

/**
 * Open to both tabs, like the sheet itself.
 *
 * Whoever can work the drop-off intake or the stock book can print a
 * label and say that they did. A Server Action is a public endpoint,
 * so this is checked here rather than relying on which page rendered
 * the button.
 */
async function canPrint(): Promise<void> {
  const access = await requirePortal();
  if (!access.can["art-admin"] && !access.can.inventory) redirect("/portal");
}

export async function markPrintedAction(codes: string[]): Promise<void> {
  await canPrint();
  await markPrinted(codes.slice(0, 60));
}

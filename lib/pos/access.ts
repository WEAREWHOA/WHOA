import type { AccountPermissions } from "@/lib/types";

/**
 * Who may work a till.
 *
 * THERE IS NO `pos` PERMISSION YET, and inventing one here would mean a
 * box that has to be ticked on every account that already takes money
 * before any of this works. So the question is answered with the
 * permissions that already mean "this person handles sales":
 *
 *   eventSales   the SELL FOR US crew, who run the stall at events and
 *                have always taken payment at one.
 *   baAdmin      sees everybody's numbers and records payouts.
 *   super admin  everything.
 *
 * Deliberately NOT artAdmin. Reviewing somebody's submission is not the
 * same job as standing at a counter, and the queue of people who can
 * approve art is not the queue of people who should be able to open a
 * register from a phone.
 *
 * WHAT THIS GATES, AND WHAT IT DOES NOT. It decides what /q/<code> does
 * when a signed-in person opens it: the register, or the product page.
 * It is not the till's own lock. The POS asks for a PIN at the device
 * (see components/pos/PosPinGate.tsx), because a phone left on a
 * counter is signed in and a PIN is what stops the next person using
 * it.
 */
export function canWorkTill(permissions: AccountPermissions, isSuperAdmin: boolean): boolean {
  return isSuperAdmin || permissions.eventSales || permissions.baAdmin;
}

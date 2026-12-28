import { WebhooksHelper } from "square";
import { revalidateTag } from "next/cache";
import { SQUARE_CATALOG_TAG } from "@/lib/catalog";
import { applySquareOrderToStock } from "@/lib/squareSaleStock";
import { syncOrder } from "@/lib/squareSync";
import { scheduleReviewRequest } from "@/lib/reviewRequests";

// Full catalog/order resyncs can take longer than the platform default —
// give the handler headroom instead of racing a short timeout.
export const maxDuration = 60;
export const runtime = "nodejs";

interface SquareWebhookEnvelope {
  type?: string;
  event_id?: string;
  data?: {
    id?: string;
    type?: string;
    object?: Record<string, unknown>;
  };
}

export async function POST(req: Request) {
  const signatureKey = process.env.SQUARE_WEBHOOK_SIGNATURE_KEY;
  if (!signatureKey) {
    console.error("square webhook: missing SQUARE_WEBHOOK_SIGNATURE_KEY");
    return new Response("Webhook not configured", { status: 500 });
  }

  const signatureHeader = req.headers.get("x-square-hmacsha256-signature");
  const rawBody = await req.text();

  if (!signatureHeader) {
    return new Response("Missing signature", { status: 401 });
  }

  const valid = await WebhooksHelper.verifySignature({
    requestBody: rawBody,
    signatureHeader,
    signatureKey,
    notificationUrl: req.url,
  });

  if (!valid) {
    return new Response("Invalid signature", { status: 401 });
  }

  let event: SquareWebhookEnvelope;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  try {
    switch (event.type) {
      // ── SQUARE IS NO LONGER AN INPUT ────────────────────────────
      //
      // These two events used to drive the shop: a catalogue change
      // resynced everything and revalidated the cache, and an
      // inventory change wrote Square's counts over our own stock.
      // Both made Square the source of truth, which is the
      // arrangement 0067 ended.
      //
      // Kept as explicit no-ops rather than deleted, because falling
      // through to `default` would look like an event we had not
      // thought about. We have. Square's own view is still readable
      // when somebody wants to compare the two: the COPY FROM SQUARE
      // button on the inventory screen runs a full sync into the
      // mirror tables on demand. It just no longer happens behind
      // our backs, and it no longer reaches what the shop sells from.
      case "catalog.version.updated":
      case "inventory.count.updated":
        break;

      case "order.updated": {
        const orderId = event.data?.id;
        if (orderId) {
          const order = await syncOrder(orderId);

          // THE SALE, NOT THE COUNT. While the shop floor is still
          // ringing up on Square hardware, this is how those sales
          // come off our shelf: one movement per line, applied
          // exactly once however many times Square tells us about
          // the order. See lib/squareSaleStock.ts and 0068.
          if (order) {
            const applied = await applySquareOrderToStock(order);
            // A sale changes what the shop can offer, so the cached
            // listing has to know. This is the only thing in this
            // handler that still touches the cache, and it is about
            // our own data rather than Square's.
            if (applied.some((line) => line.applied)) {
              revalidateTag(SQUARE_CATALOG_TAG, "max");
            }
          }
          // Asks for a review once the order is actually fulfilled, and
          // does nothing on the several other order.updated events a
          // single order produces. Caught here rather than inside, so a
          // review request can never be the reason an order fails to
          // sync and Square starts retrying a webhook that did its job.
          await scheduleReviewRequest(orderId).catch((err) =>
            console.error(`square webhook: couldn't schedule a review request for ${orderId}:`, err),
          );
        }
        break;
      }

      default:
        // Unhandled event type — ack without doing anything.
        break;
    }
  } catch (err) {
    console.error(`square webhook: failed to process ${event.type}:`, err);
    // Non-2xx so Square retries; every sync above is upsert-based, so a
    // retry is harmless even if part of the previous attempt succeeded.
    return new Response("Processing failed", { status: 500 });
  }

  return new Response("ok", { status: 200 });
}

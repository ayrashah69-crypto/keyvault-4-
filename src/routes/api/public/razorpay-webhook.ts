import { createFileRoute } from "@tanstack/react-router";
import { RZP_ORDER_ID_RE, verifyWebhookSignature } from "@/lib/razorpay-signature";

type Entity = {
  id: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  status?: string;
  error_description?: string | null;
};
type Payload = {
  event?: string;
  payload?: { payment?: { entity?: Entity }; order?: { entity?: { id: string } } };
};

export const Route = createFileRoute("/api/public/razorpay-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { getRazorpayWebhookSecret } = await import("@/lib/env.server");
        const secret = getRazorpayWebhookSecret();
        if (!secret) return new Response("Not configured", { status: 503 });
        const raw = await request.text();
        if (raw.length > 200_000) return new Response("Too large", { status: 413 });
        const sig = request.headers.get("x-razorpay-signature") ?? "";
        if (!sig || !(await verifyWebhookSignature(raw, sig, secret)))
          return new Response("Invalid signature", { status: 401 });

        let body: Payload;
        try {
          body = JSON.parse(raw);
        } catch {
          return new Response("Bad JSON", { status: 400 });
        }
        const eventType = String(body.event ?? "");
        const eventId = request.headers.get("x-razorpay-event-id") ?? "";
        if (!eventId || eventId.length > 100)
          return new Response("Missing event id", { status: 400 });

        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        // Duplicate event prevention: the event id is the primary key.
        const { data: fresh, error: insErr } = await db
          .from("payment_events")
          .upsert(
            { id: eventId, provider: "razorpay", event_type: eventType },
            { onConflict: "id", ignoreDuplicates: true },
          )
          .select("id");
        if (insErr) {
          console.error(insErr);
          return new Response("Error", { status: 500 });
        }
        if (!fresh?.length) return new Response("Duplicate", { status: 200 });

        try {
          const pay = body.payload?.payment?.entity;
          const orderRef = pay?.order_id ?? body.payload?.order?.entity?.id;
          if (
            orderRef &&
            RZP_ORDER_ID_RE.test(orderRef) &&
            (eventType === "payment.captured" ||
              eventType === "order.paid" ||
              eventType === "payment.failed")
          ) {
            const { data: known } = await db
              .from("payments")
              .select("id")
              .eq("provider", "razorpay")
              .eq("provider_ref", orderRef)
              .maybeSingle();
            if (known) {
              if (eventType === "payment.failed") {
                const { error: failErr } = await db.rpc("fail_razorpay_payment", {
                  _order_ref: orderRef,
                  _payment_id: pay?.id ?? null,
                  _reason: pay?.error_description ?? "Payment failed",
                });
                if (failErr) throw new Error(failErr.message);
              } else {
                // Re-confirm with Razorpay's API rather than trusting the payload amount alone.
                const { reconcileOrder } = await import("@/lib/razorpay.server");
                await reconcileOrder(orderRef);
              }
            }
          }
          return new Response("ok", { status: 200 });
        } catch (e) {
          console.error("webhook processing failed", e);
          // Allow Razorpay to retry this event.
          await db
            .from("payment_events")
            .delete()
            .eq("id", eventId)
            .then(undefined, () => null);
          return new Response("Retry", { status: 500 });
        }
      },
    },
  },
});

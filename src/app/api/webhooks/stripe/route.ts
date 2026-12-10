import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { db } from "@/db";
import { paymentEvents } from "@/db/schema";
import { activateSubscription } from "@/lib/payments-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "Webhook non configuré." }, { status: 503 });
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return NextResponse.json({ error: "Signature invalide." }, { status: 400 });
  }
  await db.insert(paymentEvents).values({ provider: "stripe", eventId: event.id, payload: event as unknown as Record<string, unknown> }).onConflictDoNothing();
  if (event.type === "checkout.session.completed" && event.data.object.payment_status === "paid") {
    const session = event.data.object;
    const metadata = session.metadata;
    if (metadata?.providerRef && metadata?.userId) {
      await activateSubscription({
        userId: metadata.userId,
        providerRef: metadata.providerRef,
        provider: "stripe",
        amount: (session.amount_total ?? 0) / 100,
        currency: (session.currency ?? "eur").toUpperCase(),
        plan: metadata.plan,
      });
    }
  }
  return NextResponse.json({ received: true });
}

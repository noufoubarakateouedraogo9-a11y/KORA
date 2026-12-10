import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { paymentEvents, subscriptions } from "@/db/schema";
import { activateSubscription } from "@/lib/payments-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const secret = process.env.CINETPAY_SECRET_KEY;
  if (!secret) return NextResponse.json({ error: "Webhook non configuré." }, { status: 503 });
  const form = await request.formData();
  const fields = [
    "cpm_site_id", "cpm_trans_id", "cpm_trans_date", "cpm_amount", "cpm_currency", "signature",
    "payment_method", "cel_phone_num", "cpm_phone_prefixe", "cpm_language", "cpm_version",
    "cpm_payment_config", "cpm_page_action", "cpm_custom", "cpm_designation", "cpm_error_message",
  ];
  const payload = Object.fromEntries(fields.map((field) => [field, String(form.get(field) ?? "")]));
  const expected = createHmac("sha256", secret).update(fields.map((field) => payload[field]).join("")).digest("hex");
  const received = request.headers.get("x-token") ?? "";
  const valid = received.length === expected.length && timingSafeEqual(Buffer.from(received), Buffer.from(expected));
  if (!valid) return NextResponse.json({ error: "Signature invalide." }, { status: 401 });

  const eventId = `cinetpay:${payload.cpm_trans_id}`;
  await db.insert(paymentEvents).values({ provider: "cinetpay", eventId, payload }).onConflictDoNothing();
  const [subscription] = await db.select().from(subscriptions).where(eq(subscriptions.providerRef, payload.cpm_trans_id)).limit(1);
  if (!subscription) return NextResponse.json({ error: "Transaction inconnue." }, { status: 404 });
  if (Number(payload.cpm_amount) !== Number(subscription.amount) || payload.cpm_currency !== subscription.currency) {
    return NextResponse.json({ error: "Montant ou devise non concordant." }, { status: 400 });
  }
  if (payload.signature === "ACCEPTED") {
    await activateSubscription({
      userId: subscription.userId,
      providerRef: subscription.providerRef,
      provider: payload.payment_method,
      amount: Number(subscription.amount),
      currency: subscription.currency,
      plan: subscription.plan,
    });
  }
  return NextResponse.json({ ok: true });
}

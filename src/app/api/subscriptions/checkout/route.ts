import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { z } from "zod";
import { db } from "@/db";
import { subscriptions } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { getPricing } from "@/lib/pricing";

export const dynamic = "force-dynamic";

const schema = z.object({
  channel: z.enum(["wave", "orange-money", "stripe"]).optional(),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  const pricing = getPricing(user.gender, user.countryCode);
  const channel =
    pricing.provider === "mobile-money"
      ? parsed.success && (parsed.data.channel === "wave" || parsed.data.channel === "orange-money")
        ? parsed.data.channel
        : "wave"
      : "stripe";

  const providerRef = `kora_${Date.now()}_${randomUUID().slice(0, 8)}`;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
  const description = `Abonnement mensuel Kora (30 jours) — ${user.gender === "female" ? "Femme" : "Homme"}`;

  await db.insert(subscriptions).values({
    userId: user.id,
    plan: "access-monthly",
    amount: pricing.amount.toFixed(2),
    currency: pricing.currency,
    status: "pending",
    provider: channel,
    providerRef,
  });

  try {
    if (
      pricing.provider === "mobile-money" &&
      process.env.CINETPAY_API_KEY &&
      process.env.CINETPAY_SITE_ID
    ) {
      const response = await fetch("https://api-checkout.cinetpay.com/v2/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apikey: process.env.CINETPAY_API_KEY,
          site_id: process.env.CINETPAY_SITE_ID,
          transaction_id: providerRef,
          amount: pricing.amount,
          currency: pricing.currency,
          description,
          customer_name: user.name,
          customer_surname: user.name.split(" ")[0],
          customer_email: user.email,
          notify_url: `${appUrl}/api/webhooks/cinetpay`,
          return_url: `${appUrl}/?payment=return`,
          channels: "MOBILE_MONEY",
          metadata: JSON.stringify({ userId: user.id, plan: "access-monthly", channel }),
          lang: "fr",
        }),
      });
      const data = await response.json();
      if (!response.ok || data?.code !== "201") {
        throw new Error(data?.message ?? "Passerelle Mobile Money indisponible");
      }
      return NextResponse.json({ paymentUrl: data.data.payment_url, providerRef, channel, demo: false });
    }

    if (pricing.provider === "stripe" && process.env.STRIPE_SECRET_KEY) {
      const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: user.email,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: pricing.currency.toLowerCase(),
              unit_amount: Math.round(pricing.amount * 100),
              product_data: { name: description },
            },
          },
        ],
        metadata: { providerRef, userId: user.id, plan: "access-monthly" },
        success_url: `${appUrl}/?payment=success`,
        cancel_url: `${appUrl}/?payment=cancelled`,
      });
      return NextResponse.json({ paymentUrl: session.url, providerRef, channel, demo: false });
    }

    return NextResponse.json({ paymentUrl: null, providerRef, channel, demo: true, pricing });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "Le service de paiement est momentanément indisponible." },
      { status: 502 },
    );
  }
}

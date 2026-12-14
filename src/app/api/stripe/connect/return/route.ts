import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const origin = new URL(request.url).origin;

  if (!process.env.STRIPE_SECRET_KEY) {
    return NextResponse.redirect(`${origin}/payouts?status=error`);
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(`${origin}/login`);
  }

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

  const { data: talentProfile } = await supabase
    .from("talent_profiles")
    .select("stripe_connect_account_id")
    .eq("id", user.id)
    .single();

  if (!talentProfile?.stripe_connect_account_id) {
    return NextResponse.redirect(`${origin}/payouts?status=error`);
  }

  try {
    const accountId = talentProfile.stripe_connect_account_id;
    let onboarded = false;

    try {
      // Accounts are now created via the v2 Core Accounts API as recipient-only,
      // so they never get charges_enabled. Ready = the transfers capability is active.
      const account = await stripe.v2.core.accounts.retrieve(accountId, {
        include: ["configuration.recipient"],
      });
      onboarded =
        account.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status ===
        "active";
    } catch {
      // Fallback for older accounts created through the v1 API.
      const legacy = await stripe.accounts.retrieve(accountId);
      onboarded = legacy.capabilities?.transfers === "active";
    }

    await supabase
      .from("talent_profiles")
      .update({ stripe_connect_onboarded: onboarded })
      .eq("id", user.id);

    return NextResponse.redirect(`${origin}/payouts?status=${onboarded ? "done" : "incomplete"}`);
  } catch {
    return NextResponse.redirect(`${origin}/payouts?status=error`);
  }
}

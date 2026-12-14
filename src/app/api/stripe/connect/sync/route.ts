import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createClient } from "@/lib/supabase/server";
import { syncConnectOnboarded } from "@/lib/stripe-connect";

// Called when the embedded onboarding form closes: re-checks the account with
// Stripe and saves whether the talent can now receive payouts.
export async function POST() {
  if (!process.env.STRIPE_SECRET_KEY) {
    return NextResponse.json({ error: "Payouts aren't configured yet." }, { status: 500 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "You need to be logged in." }, { status: 401 });
  }

  const { data: talentProfile } = await supabase
    .from("talent_profiles")
    .select("stripe_connect_account_id")
    .eq("id", user.id)
    .single();

  if (!talentProfile?.stripe_connect_account_id) {
    return NextResponse.json({ onboarded: false });
  }

  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    const onboarded = await syncConnectOnboarded(
      stripe,
      supabase,
      user.id,
      talentProfile.stripe_connect_account_id
    );
    return NextResponse.json({ onboarded });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't check payout status.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

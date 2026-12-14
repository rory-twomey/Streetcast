import Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Returns the talent's Stripe connected account id, creating a v2 recipient
 * account the first time. (v1 Account creation is blocked in live mode for
 * this platform, so new accounts always go through Accounts v2.)
 */
export async function getOrCreateConnectAccount(
  stripe: Stripe,
  supabase: SupabaseClient,
  user: { id: string; email?: string | null }
): Promise<string> {
  const { data: talentProfile } = await supabase
    .from("talent_profiles")
    .select("stripe_connect_account_id")
    .eq("id", user.id)
    .single();

  const existing = talentProfile?.stripe_connect_account_id ?? null;
  if (existing) return existing;

  const account = await stripe.v2.core.accounts.create({
    contact_email: user.email ?? undefined,
    dashboard: "express",
    identity: { country: "au" },
    defaults: {
      responsibilities: {
        fees_collector: "application",
        losses_collector: "application",
      },
    },
    configuration: {
      recipient: {
        capabilities: {
          stripe_balance: {
            stripe_transfers: { requested: true },
          },
        },
      },
    },
    metadata: { user_id: user.id },
  });

  await supabase
    .from("talent_profiles")
    .update({ stripe_connect_account_id: account.id })
    .eq("id", user.id);

  return account.id;
}

/**
 * Checks with Stripe whether the account can receive payouts yet, and saves
 * the result to talent_profiles.stripe_connect_onboarded.
 */
export async function syncConnectOnboarded(
  stripe: Stripe,
  supabase: SupabaseClient,
  userId: string,
  accountId: string
): Promise<boolean> {
  let onboarded = false;

  try {
    // v2 recipient accounts never get charges_enabled.
    // Ready = the transfers capability is active.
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
    .eq("id", userId);

  return onboarded;
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { loadConnectAndInitialize, type StripeConnectInstance } from "@stripe/connect-js";
import { ConnectAccountOnboarding, ConnectComponentsProvider } from "@stripe/react-connect-js";

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;

// Matches Streetcast's look (globals.css) so the form feels part of the app.
const appearance = {
  variables: {
    colorPrimary: "#0071e3",
    colorText: "#1d1d1f",
    colorSecondaryText: "#6e6e73",
    colorBorder: "#d2d2d7",
    colorBackground: "#ffffff",
    colorDanger: "#ff3b30",
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, sans-serif',
    fontSizeBase: "15px",
    borderRadius: "12px",
    buttonBorderRadius: "999px",
    formBorderRadius: "12px",
  },
};

export function StartPayoutSetupButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connect, setConnect] = useState<StripeConnectInstance | null>(null);
  const [checking, setChecking] = useState(false);

  // Fallback: Stripe-hosted onboarding, used only if the publishable key is missing.
  async function startHostedOnboarding() {
    const res = await fetch("/api/stripe/connect/onboard", { method: "POST" });
    const data = await res.json();
    if (!res.ok || !data.url) {
      throw new Error(data.error ?? "Couldn't start payout setup. Try again in a moment.");
    }
    window.location.href = data.url;
  }

  async function handleClick() {
    setError(null);
    setLoading(true);

    try {
      if (!publishableKey) {
        await startHostedOnboarding();
        return;
      }

      const instance = loadConnectAndInitialize({
        publishableKey,
        appearance,
        fonts: [
          { cssSrc: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" },
        ],
        fetchClientSecret: async () => {
          const res = await fetch("/api/stripe/connect/account-session", { method: "POST" });
          const data = await res.json();
          if (!res.ok || !data.clientSecret) {
            throw new Error(data.error ?? "Couldn't start payout setup.");
          }
          return data.clientSecret as string;
        },
      });

      setConnect(instance);
      setLoading(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach Stripe. Try again.");
      setLoading(false);
    }
  }

  async function handleExit() {
    setChecking(true);
    try {
      const res = await fetch("/api/stripe/connect/sync", { method: "POST" });
      const data = await res.json();
      if (!data.onboarded) {
        setError(
          "Thanks! Stripe is still checking a few details. We'll mark payouts as ready once that's done, check back shortly."
        );
      }
    } catch {
      // The page refresh below still shows the latest saved status.
    }
    setConnect(null);
    setChecking(false);
    router.refresh();
  }

  if (connect) {
    return (
      <div className="w-full text-left">
        {checking ? (
          <p className="text-sm text-center py-8" style={{ color: "var(--graphite)" }}>
            Checking your details…
          </p>
        ) : (
          <ConnectComponentsProvider connectInstance={connect}>
            <ConnectAccountOnboarding
              onExit={handleExit}
              onLoadError={({ error: loadError }) => {
                setError(loadError.message ?? "Couldn't load the payout form.");
                setConnect(null);
              }}
            />
          </ConnectComponentsProvider>
        )}
      </div>
    );
  }

  return (
    <div className="w-full">
      <button
        onClick={handleClick}
        disabled={loading}
        className="w-full rounded-full px-6 py-3.5 font-semibold text-white disabled:opacity-50"
        style={{ background: "var(--blue)" }}
      >
        {loading ? "Starting…" : "Set up payouts"}
      </button>
      {error && (
        <p className="text-sm mt-3" style={{ color: error.startsWith("Thanks") ? "var(--graphite)" : "var(--red)" }}>
          {error}
        </p>
      )}
    </div>
  );
}

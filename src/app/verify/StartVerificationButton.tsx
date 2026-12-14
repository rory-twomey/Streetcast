"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { loadStripe } from "@stripe/stripe-js";

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;

export function StartVerificationButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/stripe/create-verification-session", { method: "POST" });
      const data = await res.json();

      if (!res.ok || (!data.clientSecret && !data.url)) {
        setError(data.error ?? "Couldn't start verification. Try again in a moment.");
        setLoading(false);
        return;
      }

      // Fallback: Stripe-hosted page, used only if the publishable key is missing.
      if (!publishableKey || !data.clientSecret) {
        window.location.href = data.url;
        return;
      }

      const stripe = await loadStripe(publishableKey);
      if (!stripe) {
        window.location.href = data.url;
        return;
      }

      // Opens Stripe's verification as a popup over Streetcast, no redirect.
      const result = await stripe.verifyIdentity(data.clientSecret);

      if (result.error) {
        // Closing the popup early isn't an error worth shouting about.
        if (result.error.code !== "session_cancelled") {
          setError(result.error.message ?? "Verification didn't finish. Try again.");
        }
        setLoading(false);
        router.refresh();
        return;
      }

      router.push("/verify?status=pending");
      router.refresh();
    } catch {
      setError("Couldn't reach the verification service. Check your connection and try again.");
      setLoading(false);
    }
  }

  return (
    <div className="w-full">
      <button
        onClick={handleClick}
        disabled={loading}
        className="w-full rounded-full px-6 py-3.5 font-semibold text-white disabled:opacity-50"
        style={{ background: "var(--blue)" }}
      >
        {loading ? "Starting…" : "Start verification"}
      </button>
      {error && (
        <p className="text-sm mt-3" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}
    </div>
  );
}

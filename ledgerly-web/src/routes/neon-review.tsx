import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { getNeonReviewClient } from "@/integrations/neon/review-client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/neon-review")({
  component: NeonReviewPage,
});

type Status = "loading" | "signed-out" | "verified" | "unverified" | "error" | "disabled";

function NeonReviewPage() {
  const client = useRef<ReturnType<typeof getNeonReviewClient> | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [busy, setBusy] = useState(false);

  async function verify(c: NonNullable<typeof client.current>) {
    const session = await c.auth.getSession();
    if (session.error) throw new Error("Session check failed");
    if (!session.data?.session) return "signed-out" as const;
    const result = await c.rpc("review_google_identity_verified", {});
    if (result.error || typeof result.data !== "boolean") throw new Error("Identity check failed");
    return result.data ? ("verified" as const) : ("unverified" as const);
  }

  useEffect(() => {
    if (import.meta.env.VITE_NEON_REVIEW_ENABLED !== "true") {
      setStatus("disabled");
      return;
    }
    let active = true;
    try {
      const c = getNeonReviewClient();
      client.current = c;
      void verify(c)
        .then((s) => {
          if (active) setStatus(s);
        })
        .catch(() => {
          if (active) setStatus("error");
        });
    } catch {
      setStatus("error");
    }
    return () => {
      active = false;
      client.current = null;
    };
  }, []);

  async function signIn() {
    if (!client.current || busy) return;
    setBusy(true);
    try {
      const { error } = await client.current.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: new URL("/neon-review", window.location.origin).href },
      });
      if (error) throw error;
    } catch {
      setStatus("error");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!client.current || busy) return;
    setBusy(true);
    try {
      const { error } = await client.current.auth.signOut();
      if (error) throw error;
      setStatus("signed-out");
    } catch {
      setStatus("error");
    } finally {
      setBusy(false);
    }
  }

  const messages: Record<Status, string> = {
    loading: "Checking your Neon session…",
    "signed-out": "Sign in using the Google account you used for Ledgerly.",
    verified:
      "Your original Google identity matches the migrated account. Financial access remains disabled during review.",
    unverified:
      "Your session is signed in, but the original Google identity could not be verified. Financial access remains disabled.",
    error:
      "Verification could not be completed. Retry or sign out. No financial data was requested.",
    disabled: "Neon migration review is disabled in this environment.",
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-5 p-6">
      <h1 className="text-2xl font-semibold">Ledgerly Google account verification</h1>
      <p role="status">{messages[status]}</p>
      {status === "signed-out" && (
        <Button disabled={busy} onClick={signIn}>
          Continue with Google
        </Button>
      )}
      {(status === "verified" || status === "unverified" || status === "error") &&
        client.current && (
          <Button variant="outline" disabled={busy} onClick={signOut}>
            Sign out of Neon
          </Button>
        )}
      {status === "error" && (
        <Button variant="outline" onClick={() => window.location.reload()}>
          Retry
        </Button>
      )}
    </main>
  );
}

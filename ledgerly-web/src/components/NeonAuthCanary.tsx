import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  classifyCanarySession,
  createAuthCanary,
  type CanaryState,
} from "@/integrations/neon/auth-canary";

export function NeonAuthCanary() {
  const client = useRef<ReturnType<typeof createAuthCanary> | null>(null);
  const [state, setState] = useState<CanaryState | "loading">("loading");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    try {
      const auth = createAuthCanary({
        enabled: import.meta.env.VITE_NEON_REVIEW_ENABLED === "true",
        mode: import.meta.env.VITE_NEON_REVIEW_MODE,
        authUrl: import.meta.env.VITE_NEON_REVIEW_AUTH_URL,
        origin: window.location.origin,
      });
      client.current = auth;
      void auth
        .getSession()
        .then((result) => {
          if (active) setState(classifyCanarySession(result));
        })
        .catch(() => {
          if (active) setState("error");
        });
    } catch {
      setState("error");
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
      const result = await client.current.signIn.social({
        provider: "google",
        callbackURL: new URL("/neon-review", window.location.origin).href,
      });
      if (result.error) throw new Error("Sign-in failed");
    } catch {
      setState("error");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!client.current || busy) return;
    setBusy(true);
    try {
      const result = await client.current.signOut();
      if (result.error) throw new Error("Sign-out failed");
      setState(classifyCanarySession(await client.current.getSession()));
    } catch {
      setState("error");
    } finally {
      setBusy(false);
    }
  }

  const messages = {
    loading: "Checking the existing Neon session…",
    "signed-out": "No active Neon session. Sign in with your approved Google test account.",
    "session-verified":
      "Neon returned an active session with a verified email. Reload to check restoration, then sign out. This does not verify migrated account ownership.",
    "email-unverified":
      "Neon returned an active session but email is not verified. Do not continue to financial access.",
    error:
      "The session check could not be completed. Check the preview configuration, Google consent test users and trusted domains.",
  };
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-semibold">Ledgerly Google sign-in checkpoint</h1>
      <p className="text-sm text-muted-foreground">
        Authentication only. Signing in may create an Auth user on the selected branch. No business
        records are read or changed.
      </p>
      <p role="status" aria-live="polite">
        {messages[state]}
      </p>
      {state === "signed-out" && (
        <Button disabled={busy} onClick={signIn}>
          Continue with Google
        </Button>
      )}
      {(state === "session-verified" || state === "email-unverified" || state === "error") &&
        client.current && (
          <Button variant="outline" disabled={busy} onClick={signOut}>
            Sign out of Neon
          </Button>
        )}
      {state !== "loading" && (
        <Button variant="outline" disabled={busy} onClick={() => window.location.reload()}>
          Recheck session
        </Button>
      )}
    </main>
  );
}

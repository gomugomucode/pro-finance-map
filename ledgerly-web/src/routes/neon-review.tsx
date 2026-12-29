import { NeonAuthCanary } from "@/components/NeonAuthCanary";
import { reviewMode } from "@/integrations/neon/review-policy";
import { NeonPilot } from "@/components/NeonPilot";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { getNeonReviewClient } from "@/integrations/neon/review-client";
import { Button } from "@/components/ui/button";
import { parseReviewAccess, type ReviewAccess } from "@/integrations/neon/review-access";

export const Route = createFileRoute("/neon-review")({
  component: NeonReviewRoute,
});

function NeonReviewRoute() {
  if (import.meta.env.VITE_NEON_REVIEW_ENABLED !== "true") {
    return <main className="p-6">Neon migration review is disabled in this environment.</main>;
  }
  try {
    if (reviewMode(import.meta.env.VITE_NEON_REVIEW_MODE) === "auth-only")
      return <NeonAuthCanary />;
    return <NeonReviewPage />;
  } catch {
    return (
      <main className="p-6" role="alert">
        Invalid Neon review configuration.
      </main>
    );
  }
}

type Status =
  | "loading"
  | "signed-out"
  | "verified"
  | "unverified"
  | "session-error"
  | "identity-error"
  | "error"
  | "disabled";

function NeonReviewPage() {
  const client = useRef<ReturnType<typeof getNeonReviewClient> | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [busy, setBusy] = useState(false);
  const [access, setAccess] = useState<ReviewAccess | null>(null);
  const [accessError, setAccessError] = useState(false);
  const [inviteMessage, setInviteMessage] = useState("");

  async function verify(c: NonNullable<typeof client.current>) {
    // A session transport error is not evidence of a verified identity or signed-out state.
    try {
      const session = await c.auth.getSession();
      if (session.error) return "session-error" as const;
      if (!session.data?.session) return "signed-out" as const;
    } catch {
      return "session-error" as const;
    }
    try {
      const result = await c.rpc("review_google_identity_verified", {});
      if (result.error || typeof result.data !== "boolean") return "identity-error" as const;
      return result.data ? ("verified" as const) : ("unverified" as const);
    } catch {
      return "identity-error" as const;
    }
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

  async function checkBusinessAccess() {
    if (!client.current || busy || status !== "verified") return;
    setBusy(true);
    setAccess(null);
    setAccessError(false);
    try {
      const result = await client.current.rpc("review_business_access", {});
      if (result.error) throw result.error;
      setAccess(parseReviewAccess(result.data));
    } catch {
      setAccessError(true);
    } finally {
      setBusy(false);
    }
  }

  async function acceptMigratedInvites() {
    if (!client.current || busy || status !== "verified") return;
    setBusy(true);
    setInviteMessage("");
    setAccess(null);
    try {
      const result = await client.current.rpc("review_accept_migrated_staff_invites", {});
      if (
        result.error ||
        typeof result.data !== "number" ||
        !Number.isSafeInteger(result.data) ||
        result.data < 0
      )
        throw new Error("Unconfirmed invitation acceptance");
      setInviteMessage(
        result.data
          ? `${result.data} verified invitation(s) accepted in review. Refresh permissions to check.`
          : "No new matching invitations were found.",
      );
    } catch {
      setInviteMessage(
        "Invitation acceptance could not be confirmed. Retry in the review environment.",
      );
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
      setAccess(null);
      setAccessError(false);
      setInviteMessage("");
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
      "Your original Google identity matches the migrated account. Production financial access remains disabled during review.",
    unverified:
      "Your session is signed in, but the original Google identity could not be verified. Financial access remains disabled.",
    "session-error":
      "Neon session check failed. Try starting a fresh Google sign-in, or retry the session check. No financial data was requested.",
    "identity-error":
      "Signed in, but the identity checkpoint could not run. No financial data was requested.",
    error:
      "Verification could not be completed. Retry or sign out. No financial data was requested.",
    disabled: "Neon migration review is disabled in this environment.",
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-5 p-6">
      <h1 className="text-2xl font-semibold">Ledgerly Google account verification</h1>
      <p role="status">{messages[status]}</p>
      {(status === "signed-out" || status === "session-error") && client.current && (
        <Button disabled={busy} onClick={signIn}>
          Continue with Google
        </Button>
      )}
      {status === "verified" && (
        <section aria-label="Business permission checkpoint" className="space-y-3">
          <Button variant="outline" disabled={busy} onClick={checkBusinessAccess}>
            Check migrated business permissions
          </Button>
          <Button variant="outline" disabled={busy} onClick={acceptMigratedInvites}>
            Accept matching migrated staff invitations
          </Button>
          {inviteMessage && (
            <p role="status" className="text-sm">
              {inviteMessage}
            </p>
          )}
          {accessError && (
            <p role="alert">
              The permission checkpoint could not run. Financial access stays disabled.
            </p>
          )}
          {access && (
            <div role="status" className="space-y-3">
              <p>
                {access.workspaces.length} active workspace role(s) found. No financial data was
                requested.
              </p>
              {access.workspaces.map((workspace, index) => (
                <details key={index} className="rounded-lg border p-3">
                  <summary className="cursor-pointer font-medium capitalize">
                    {workspace.role} · {workspace.permissions.length} permissions
                  </summary>
                  <ul className="mt-2 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
                    {workspace.permissions.map((permission) => (
                      <li key={permission} className="break-words">
                        {permission}
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          )}
        </section>
      )}
      {status === "verified" &&
        client.current &&
        import.meta.env.VITE_NEON_PILOT_ENABLED === "true" && <NeonPilot client={client.current} />}
      {(status === "verified" ||
        status === "unverified" ||
        status === "identity-error" ||
        status === "session-error" ||
        status === "error") &&
        client.current && (
          <Button variant="outline" disabled={busy} onClick={signOut}>
            Sign out of Neon
          </Button>
        )}
      {(status === "error" || status === "session-error" || status === "identity-error") && (
        <Button variant="outline" onClick={() => window.location.reload()}>
          Retry
        </Button>
      )}
    </main>
  );
}

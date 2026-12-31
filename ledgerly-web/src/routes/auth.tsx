import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import {
  authCallbackUrl,
  clearAuthDestination,
  pendingAuthDestination,
  rememberAuthDestination,
  safeAuthRedirect,
} from "@/lib/auth-redirect";
import { supabase } from "@/integrations/supabase/client";
import { BusinessPreview } from "@/components/BusinessPreview";
import { useTheme } from "@/hooks/useTheme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Store, Loader2, Moon, Sun, Eye, EyeOff } from "lucide-react";

const searchSchema = z.object({
  mode: z.enum(["signin", "signup", "forgot", "reset"]).optional(),
  redirect: z.string().optional(),
});

export const Route = createFileRoute("/auth")({
  validateSearch: (s) => searchSchema.parse(s),
  component: AuthPage,
});

function AuthPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot" | "reset">(
    search.mode ?? "signin",
  );
  const [channel, setChannel] = useState<"email" | "phone">("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  const supabaseConfigured = Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  );
  const redirectTo = safeAuthRedirect(
    search.redirect ?? (typeof window !== "undefined" ? pendingAuthDestination() : null),
  );

  useEffect(() => {
    if (mode === "reset") return;
    if (!supabaseConfigured) return;
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        clearAuthDestination();
        navigate({ to: redirectTo, replace: true });
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setMode("reset");
        return;
      }
      if (event === "SIGNED_IN") {
        clearAuthDestination();
        navigate({ to: redirectTo, replace: true });
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [navigate, redirectTo, mode, supabaseConfigured]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const cleanEmail = email.trim();
      if (!supabaseConfigured) throw new Error("Supabase is not configured.");

      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: `${window.location.origin}/auth?mode=reset`,
        });
        if (error) throw error;
        toast.success("Password reset link sent to your email.");
        setMode("signin");
        return;
      }

      if (mode === "reset") {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        toast.success("Password updated. Redirecting...");
        navigate({ to: "/business", replace: true });
        return;
      }

      if (channel === "phone") {
        const normalizedPhone = phone.startsWith("+") ? phone : `+977${phone.replace(/\D/g, "")}`;
        if (!otpSent) {
          const { error } = await supabase.auth.signInWithOtp({ phone: normalizedPhone });
          if (error) throw error;
          setOtpSent(true);
          toast.success(`OTP sent to ${normalizedPhone}`);
        } else {
          const { error } = await supabase.auth.verifyOtp({
            phone: normalizedPhone,
            token: otp,
            type: "sms",
          });
          if (error) throw error;
          toast.success("Phone verified");
        }
        return;
      }

      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: authCallbackUrl(window.location.origin),
            data: { display_name: name || undefined, workspace_type: "business" },
          },
        });
        if (error) throw error;
        toast.success("Account created. Check your email if verification is required.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
      }
    } catch {
      toast.error("Authentication could not be completed. Check your details and try again.");
    } finally {
      setLoading(false);
    }
  };

  const onGoogle = async () => {
    setLoading(true);
    try {
      if (!supabaseConfigured) throw new Error("Supabase is not configured.");
      rememberAuthDestination(redirectTo);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: authCallbackUrl(window.location.origin),
        },
      });
      if (error) throw error;
    } catch {
      clearAuthDestination();
      toast.error("Google sign-in could not start. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background text-foreground">
      <div className="flex flex-col justify-between px-6 py-8 sm:px-12">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex min-h-11 sm:min-h-0 items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Store className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold tracking-tight">KhataFlow</span>
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 sm:h-8 sm:w-8"
            aria-label="Toggle theme"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>

        <div className="mx-auto w-full max-w-md py-8">
          <div
            className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-8"
            data-auth-ready={hydrated}
          >
            <h1 className="text-2xl font-bold tracking-tight">
              {mode === "signup"
                ? "Create your business account"
                : mode === "forgot"
                  ? "Reset your password"
                  : mode === "reset"
                    ? "Set a new password"
                    : "Sign in to KhataFlow"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {mode === "forgot"
                ? "Enter your account email to receive a password recovery link."
                : mode === "reset"
                  ? "Choose a new password with at least 8 characters."
                  : "Access your sales, inventory, party ledgers, and reports."}
            </p>

            {!supabaseConfigured && (
              <div className="mt-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
                <strong>Auth not configured:</strong> Set the Supabase URL and publishable key in{" "}
                <code>ledgerly-web/.env.local</code> and restart the server.
              </div>
            )}

            <fieldset disabled={!hydrated} className="min-w-0">
              {(mode === "signin" || mode === "signup") && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onGoogle}
                    disabled={loading || !supabaseConfigured}
                    className="mt-5 w-full"
                  >
                    <GoogleIcon /> Continue with Google
                  </Button>

                  <div className="mt-4 flex rounded-lg border border-border p-1 bg-muted/50 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => {
                        setChannel("email");
                        setOtpSent(false);
                      }}
                      className={`flex-1 min-h-11 sm:min-h-0 rounded-md py-1.5 transition ${
                        channel === "email"
                          ? "bg-card shadow-2xs text-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      Email
                    </button>
                    <button
                      type="button"
                      onClick={() => setChannel("phone")}
                      className={`flex-1 min-h-11 sm:min-h-0 rounded-md py-1.5 transition ${
                        channel === "phone"
                          ? "bg-card shadow-2xs text-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      Phone OTP (+977)
                    </button>
                  </div>
                </>
              )}

              <form className="mt-5 space-y-4" onSubmit={onSubmit}>
                {mode === "signup" && channel === "email" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="name">Full Name</Label>
                    <Input
                      id="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Aarav Shrestha"
                    />
                  </div>
                )}

                {channel === "phone" && (mode === "signin" || mode === "signup") ? (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="phone">Mobile Number</Label>
                      <div className="flex gap-2">
                        <span className="inline-flex items-center rounded-md border border-border bg-muted px-3 text-xs font-mono">
                          +977
                        </span>
                        <Input
                          id="phone"
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="98XXXXXXXX"
                        />
                      </div>
                    </div>
                    {otpSent && (
                      <div className="space-y-1.5">
                        <Label htmlFor="otp">Verification Code</Label>
                        <Input
                          id="otp"
                          required
                          value={otp}
                          onChange={(e) => setOtp(e.target.value)}
                          placeholder="6-digit OTP"
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {mode !== "reset" && (
                      <div className="space-y-1.5">
                        <Label htmlFor="email">Email</Label>
                        <Input
                          id="email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@business.com"
                        />
                      </div>
                    )}
                    {mode !== "forgot" && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="password">Password</Label>
                          {mode === "signin" && (
                            <button
                              type="button"
                              onClick={() => setMode("forgot")}
                              className="inline-flex min-h-11 sm:min-h-0 items-center text-xs text-primary hover:underline"
                            >
                              Forgot password?
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <Input
                            id="password"
                            type={showPassword ? "text" : "password"}
                            required
                            minLength={8}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Minimum 8 characters"
                            className="pr-11"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            className="absolute right-0 top-0 grid h-11 w-11 sm:h-9 sm:w-9 place-items-center text-muted-foreground hover:text-foreground"
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                <Button type="submit" disabled={loading || !supabaseConfigured} className="w-full">
                  {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {mode === "forgot"
                    ? "Send Reset Link"
                    : mode === "reset"
                      ? "Update Password"
                      : channel === "phone"
                        ? otpSent
                          ? "Verify OTP"
                          : "Send OTP"
                        : mode === "signup"
                          ? "Create Account"
                          : "Sign In"}
                </Button>
              </form>

              <div className="mt-5 text-center text-xs text-muted-foreground">
                {mode === "forgot" || mode === "reset" ? (
                  <button
                    type="button"
                    onClick={() => setMode("signin")}
                    className="inline-flex min-h-11 sm:min-h-0 items-center px-1 font-medium text-primary hover:underline"
                  >
                    Back to sign in
                  </button>
                ) : (
                  <p>
                    {mode === "signup" ? "Already have an account?" : "New to KhataFlow?"}{" "}
                    <button
                      type="button"
                      onClick={() => setMode(mode === "signup" ? "signin" : "signup")}
                      className="inline-flex min-h-11 sm:min-h-0 items-center px-1 font-medium text-primary hover:underline"
                    >
                      {mode === "signup" ? "Sign in" : "Create account"}
                    </button>
                  </p>
                )}
              </div>
            </fieldset>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} KhataFlow</span>
          {import.meta.env.DEV &&
            import.meta.env.VITE_NEON_REVIEW_ENABLED === "true" &&
            import.meta.env.VITE_NEON_REVIEW_MODE === "auth-only" && (
              <Link
                to="/neon-review"
                className="font-medium text-teal-700 underline underline-offset-4 dark:text-teal-300"
              >
                Test Neon Google sign-in
              </Link>
            )}
        </div>
      </div>

      <aside className="hidden min-w-0 flex-col justify-center gap-8 border-l border-border bg-gradient-to-br from-teal-50 via-slate-50 to-white px-10 py-12 dark:from-teal-950/40 dark:via-background dark:to-card lg:flex xl:px-16">
        <div className="max-w-lg">
          <p className="text-sm font-semibold text-teal-700 dark:text-teal-300">
            KhataFlow for Nepal
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight xl:text-4xl">
            Your business, in one place.
          </h2>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            Manage sales, customer and supplier khata, stock and business reports from one
            workspace.
          </p>
        </div>
        <BusinessPreview />
      </aside>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg className="mr-2 h-4 w-4" viewBox="0 0 48 48" aria-hidden>
      <path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.5 13.3l7.9 6.1C12.4 13.1 17.7 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.4 5.8c4.3-4 6.8-9.8 6.8-17.5z"
      />
      <path
        fill="#FBBC05"
        d="M10.4 28.6c-.5-1.5-.8-3-.8-4.6s.3-3.1.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.5 10.7l7.9-6.1z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2 1.4-4.7 2.3-8.5 2.3-6.3 0-11.6-3.6-13.6-8.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"
      />
    </svg>
  );
}

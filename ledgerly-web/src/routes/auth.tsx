import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Store, Loader2, ShieldCheck, CheckCircle2 } from "lucide-react";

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
  const [mode, setMode] = useState<"signin" | "signup" | "forgot" | "reset">(
    search.mode ?? "signin",
  );
  const [channel, setChannel] = useState<"email" | "phone">("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const supabaseConfigured = Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  );

  useEffect(() => {
    if (mode === "reset" || !supabaseConfigured) return;
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: search.redirect || "/business", replace: true });
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setMode("reset");
        return;
      }
      if (event === "SIGNED_IN") {
        navigate({ to: search.redirect || "/business", replace: true });
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [navigate, search.redirect, mode, supabaseConfigured]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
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
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth`,
            data: {
              display_name: name || undefined,
              workspace_type: "business",
            },
          },
        });
        if (error) throw error;
        toast.success("Account created. Check your email if verification is enabled.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const onGoogle = async () => {
    setLoading(true);
    try {
      const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth`,
          queryParams: googleClientId ? { client_id: googleClientId } : undefined,
        },
      });
      if (error) throw error;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Google sign-in failed");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      {/* Left Auth Panel */}
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-8 inline-flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Store className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold tracking-tight">KhataFlow</span>
          </Link>

          <div className="card-elevated p-6 sm:p-8">
            <h1 className="text-xl font-bold tracking-tight">
              {mode === "signup"
                ? "Create your business account"
                : mode === "forgot"
                  ? "Reset your password"
                  : mode === "reset"
                    ? "Set a new password"
                    : "Sign in to KhataFlow"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "forgot"
                ? "We will send a recovery link to your email."
                : mode === "reset"
                  ? "Enter a strong password of at least 8 characters."
                  : "Manage sales, inventory, party ledgers, and staff in one place."}
            </p>

            {!supabaseConfigured && (
              <div className="mt-4 rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs text-foreground">
                <strong>Supabase not configured:</strong> Copy <code>ledgerly-web/.env.example</code>{" "}
                to <code>ledgerly-web/.env</code> and add your Supabase URL & keys, then restart the
                dev server to sign in.
              </div>
            )}

            {(mode === "signin" || mode === "signup") && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onGoogle}
                  disabled={loading}
                  className="mt-5 w-full"
                >
                  <GoogleIcon /> Continue with Google
                </Button>

                <div className="mt-4 flex rounded-lg border border-border p-1 bg-muted/40 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setChannel("email");
                      setOtpSent(false);
                    }}
                    className={`flex-1 rounded-md py-1.5 transition ${
                      channel === "email" ? "bg-card shadow-xs text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    Email & Password
                  </button>
                  <button
                    type="button"
                    onClick={() => setChannel("phone")}
                    className={`flex-1 rounded-md py-1.5 transition ${
                      channel === "phone" ? "bg-card shadow-xs text-foreground" : "text-muted-foreground"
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
                    placeholder="e.g. Aarav Shrestha"
                  />
                </div>
              )}

              {channel === "phone" && (mode === "signin" || mode === "signup") ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="phone">Mobile Number</Label>
                    <div className="flex gap-2">
                      <span className="inline-flex items-center rounded-md border border-border bg-muted px-3 text-sm font-mono">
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
                            className="text-xs text-primary hover:underline"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <Input
                        id="password"
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                      />
                    </div>
                  )}
                </>
              )}

              <Button type="submit" disabled={loading} className="w-full">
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

            <div className="mt-5 text-center text-xs text-muted-foreground space-y-1">
              {mode === "forgot" || mode === "reset" ? (
                <button
                  type="button"
                  onClick={() => setMode("signin")}
                  className="font-semibold text-primary hover:underline"
                >
                  Back to Sign In
                </button>
              ) : (
                <p>
                  {mode === "signup" ? "Already have an account?" : "New to KhataFlow?"}{" "}
                  <button
                    type="button"
                    onClick={() => setMode(mode === "signup" ? "signin" : "signup")}
                    className="font-semibold text-primary hover:underline"
                  >
                    {mode === "signup" ? "Sign in" : "Create account"}
                  </button>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right Onboarding Showcase Panel */}
      <div className="hidden lg:flex flex-col justify-between bg-surface border-l border-border p-12">
        <div className="inline-flex items-center gap-2 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-primary w-fit">
          <ShieldCheck className="h-4 w-4" /> Multi-Tenant Postgres RLS Security
        </div>
        <div className="max-w-md space-y-6">
          <h2 className="text-3xl font-bold tracking-tight">
            Multi-business accounting, built for speed and accuracy.
          </h2>
          <ul className="space-y-3 text-sm text-muted-foreground">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
              <span>Atomic sales invoices, partial payments, and automatic stock updates</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
              <span>Customer & supplier credit ledgers with printable statements</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
              <span>Role-based staff permissions for Owners, Managers, Cashiers, and Accountants</span>
            </li>
          </ul>
        </div>
        <p className="text-xs text-muted-foreground">
          © {new Date().getFullYear()} KhataFlow Business Management Platform
        </p>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg className="mr-2 h-4 w-4" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.5 13.3l7.9 6.1C12.4 13.1 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.4 5.8c4.3-4 6.8-9.8 6.8-17.5z" />
      <path fill="#FBBC05" d="M10.4 28.6c-.5-1.5-.8-3-.8-4.6s.3-3.1.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.5 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2 1.4-4.7 2.3-8.5 2.3-6.3 0-11.6-3.6-13.6-8.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

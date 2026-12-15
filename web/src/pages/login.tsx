import { AlertCircle, ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Button } from "../components/ui/button";
import { Field, Input } from "../components/ui/input";
import { ApiError } from "../lib/api";
import { isAdminRole, useAuth } from "../lib/auth";

export function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={isAdminRole(user.role) ? "/admin" : "/app"} replace />;
  }

  const from = (location.state as { from?: string } | null)?.from;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!identifier.trim() || !password) {
      setError("Enter your username or email and your password.");
      return;
    }
    setSubmitting(true);
    try {
      const loggedIn = await login(identifier.trim(), password);
      const destination = from && from !== "/login" ? from : isAdminRole(loggedIn.role) ? "/admin" : "/app";
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign in failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.05fr]">
      <div className="hidden flex-col justify-between bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded bg-white/10 text-[11px] font-bold text-white">
            SP
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Smart Panchayat</p>
            <p className="text-[10px] uppercase tracking-wider text-sidebar-muted">
              Gram Panchayat Platform
            </p>
          </div>
        </Link>

        <div className="max-w-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted">
            Alandi Gram Panchayat
          </p>
          <h2 className="mt-3 text-2xl font-semibold leading-snug text-white">
            One secure workspace for residents, Sarpanch and Panchayat staff.
          </h2>
          <ul className="mt-6 space-y-3 text-sm text-sidebar-foreground/85">
            <li className="flex gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6fd3ac]" />
              Role-based access. Residents see only their own household.
            </li>
            <li className="flex gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6fd3ac]" />
              Personal identifiers are never stored in plain text.
            </li>
            <li className="flex gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6fd3ac]" />
              Administrative actions are recorded in the audit trail.
            </li>
          </ul>
        </div>

        <p className="text-[11px] text-sidebar-muted">
          Demonstration deployment · Synthetic records only
        </p>
      </div>

      <div className="flex flex-col bg-background">
        <div className="flex items-center justify-between px-5 py-4 sm:px-8">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to home
          </Link>
          <Link to="/register" className="text-sm font-medium text-primary hover:underline">
            Create account
          </Link>
        </div>

        <div className="flex flex-1 items-center justify-center px-5 pb-12 sm:px-8">
          <div className="w-full max-w-sm">
            <h1 className="text-xl font-semibold tracking-tight">Sign in</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Use the account issued by your Gram Panchayat.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <Field label="Username or email" htmlFor="identifier" required>
                <Input
                  id="identifier"
                  name="username"
                  autoComplete="username"
                  value={identifier}
                  onChange={(event) => setIdentifier(event.target.value)}
                  placeholder="e.g. resident or name@example.com"
                  aria-invalid={!!error}
                />
              </Field>

              <Field label="Password" htmlFor="password" required>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="pr-10"
                    aria-invalid={!!error}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </Field>

              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-md border border-[#f3cdca] bg-[#fdeceb] p-3 text-xs text-[#9c1c13] dark:border-[#4c2723] dark:bg-[#2d1614] dark:text-[#f0978d]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                    Signing in…
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5" /> Sign in
                  </>
                )}
              </Button>
            </form>

            <p className="mt-4 text-xs text-muted-foreground">
              The service may take up to a minute to start if it has been idle.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

import { AlertCircle, ArrowLeft, CheckCircle2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Button } from "../components/ui/button";
import { Field, Input, Select } from "../components/ui/input";
import { ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { LANGUAGES } from "../lib/i18n";

export function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    full_name: "",
    username: "",
    email: "",
    phone_number: "",
    password: "",
    confirm: "",
    preferred_language: "mr",
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to="/app" replace />;

  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (form.full_name.trim().length < 2) return setError("Enter your full name.");
    if (form.username.trim().length < 3) return setError("Username must be at least 3 characters.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setError("Enter a valid email address.");
    if (form.password.length < 6) return setError("Password must be at least 6 characters.");
    if (form.password !== form.confirm) return setError("Passwords do not match.");

    setSubmitting(true);
    try {
      await register({
        full_name: form.full_name.trim(),
        username: form.username.trim().toLowerCase(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: "Family Head",
        phone_number: form.phone_number.trim() || undefined,
        preferred_language: form.preferred_language,
      });
      navigate("/app", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Registration failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-2xl px-5 py-8 sm:px-8">
        <Link to="/login" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
        </Link>

        <div className="mt-6 rounded-lg border border-border bg-card p-6 sm:p-8">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">Resident registration</p>
          <h1 className="mt-2 text-xl font-semibold tracking-tight">Create your citizen account</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            This account lets you register one household, add family members and track grievances. Panchayat staff
            accounts are created by the Panchayat administrator.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 grid gap-4 sm:grid-cols-2" noValidate>
            <div className="sm:col-span-2">
              <Field label="Full name" htmlFor="full_name" required>
                <Input id="full_name" value={form.full_name} onChange={update("full_name")} autoComplete="name" />
              </Field>
            </div>
            <Field label="Username" htmlFor="username" required hint="Used to sign in. Letters and numbers only.">
              <Input id="username" value={form.username} onChange={update("username")} autoComplete="username" />
            </Field>
            <Field label="Email" htmlFor="email" required>
              <Input id="email" type="email" value={form.email} onChange={update("email")} autoComplete="email" />
            </Field>
            <Field label="Mobile number" htmlFor="phone" hint="Optional. Used by the Panchayat to contact you.">
              <Input id="phone" value={form.phone_number} onChange={update("phone_number")} autoComplete="tel" placeholder="+91" />
            </Field>
            <Field label="Preferred language" htmlFor="language">
              <Select id="language" value={form.preferred_language} onChange={update("preferred_language")}>
                {LANGUAGES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Password" htmlFor="password" required hint="At least 6 characters.">
              <Input id="password" type="password" value={form.password} onChange={update("password")} autoComplete="new-password" />
            </Field>
            <Field label="Confirm password" htmlFor="confirm" required>
              <Input id="confirm" type="password" value={form.confirm} onChange={update("confirm")} autoComplete="new-password" />
            </Field>

            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-md border border-[#f3cdca] bg-[#fdeceb] p-3 text-xs text-[#9c1c13] dark:border-[#4c2723] dark:bg-[#2d1614] dark:text-[#f0978d] sm:col-span-2">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="sm:col-span-2">
              <p className="mb-3 flex items-start gap-2 rounded-md border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                Do not enter real Aadhaar numbers. The platform does not store them in plain text.
              </p>
              <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
                {submitting ? "Creating account…" : "Create account"}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

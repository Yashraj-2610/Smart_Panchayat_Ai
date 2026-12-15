import {
  ArrowRight,
  BrainCircuit,
  ClipboardCheck,
  FileCheck2,
  Home,
  Landmark,
  Languages,
  MapPinned,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "../components/ui/button";
import { useI18n } from "../lib/i18n";

const capabilities = [
  { icon: Home, title: "landing.feature.records", body: "landing.feature.recordsBody" },
  { icon: ClipboardCheck, title: "landing.feature.grievances", body: "landing.feature.grievancesBody" },
  { icon: BrainCircuit, title: "landing.feature.decision", body: "landing.feature.decisionBody" },
  { icon: MapPinned, title: "landing.feature.wards", body: "landing.feature.wardsBody" },
  { icon: Languages, title: "landing.feature.multilingual", body: "landing.feature.multilingualBody" },
  { icon: ShieldCheck, title: "landing.feature.audit", body: "landing.feature.auditBody" },
];

const lifecycle = ["Submitted", "Under review", "In progress", "Resolved"];

export function Landing() {
  const { t } = useI18n();

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-primary text-[11px] font-bold text-primary-foreground">
              SP
            </div>
            <div>
              <p className="text-sm font-semibold leading-tight">Smart Panchayat</p>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Gram Panchayat Platform
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/register" className="hidden text-sm text-muted-foreground hover:text-foreground sm:block">
              Create resident account
            </Link>
            <Button asChild size="sm">
              <Link to="/login">Sign in</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        <section className="border-b border-border bg-card">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:py-20">
            <div className="flex flex-col justify-center">
              <p className="mb-3 inline-flex w-fit items-center gap-2 rounded border border-border bg-muted px-2.5 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                <Landmark className="h-3.5 w-3.5" />
                Gram Panchayat Management & Decision Support
              </p>
              <h1 className="text-balance text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-[2.75rem]">
                {t("landing.headline")}
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
                {t("landing.subhead")}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Button asChild size="lg">
                  <Link to="/login">
                    {t("landing.residentCta")}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="secondary">
                  <Link to="/login">{t("landing.adminCta")}</Link>
                </Button>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">{t("landing.demo")}</p>
            </div>

            <div className="grid gap-3 self-center sm:grid-cols-2 lg:grid-cols-1">
              <Link
                to="/login"
                className="group rounded-lg border border-border bg-background p-5 transition-colors hover:border-primary/40 hover:bg-muted/40"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded bg-secondary text-secondary-foreground">
                    <Home className="h-4 w-4" />
                  </span>
                  <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </div>
                <p className="mt-3 text-sm font-semibold">{t("portal.resident")}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Household records, family members, grievances and scheme discovery for citizens.
                </p>
              </Link>
              <Link
                to="/login"
                className="group rounded-lg border border-border bg-background p-5 transition-colors hover:border-primary/40 hover:bg-muted/40"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded bg-secondary text-secondary-foreground">
                    <ClipboardCheck className="h-4 w-4" />
                  </span>
                  <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </div>
                <p className="mt-3 text-sm font-semibold">{t("portal.admin")}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Ward analytics, grievance management, AI findings, planning and Gram Sabha records.
                </p>
              </Link>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="rounded-lg border border-border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Grievance lifecycle
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Every complaint keeps its status history and resolution note.
                </p>
              </div>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <FileCheck2 className="h-3.5 w-3.5" /> Audited actions
              </span>
            </div>
            <ol className="mt-5 grid gap-2 sm:grid-cols-4">
              {lifecycle.map((step, index) => (
                <li
                  key={step}
                  className="flex items-center gap-2 rounded border border-border bg-background px-3 py-2.5 text-xs"
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-secondary text-[10px] font-semibold text-secondary-foreground">
                    {index + 1}
                  </span>
                  <span className="font-medium">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-t border-border bg-card">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
            <h2 className="text-lg font-semibold tracking-tight">Built for day-to-day Panchayat work</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Each module uses records stored in the Gram Panchayat database. No placeholder metrics.
            </p>
            <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {capabilities.map((item) => (
                <div key={item.title} className="rounded-lg border border-border p-5">
                  <item.icon className="h-4 w-4 text-primary" />
                  <p className="mt-3 text-sm font-medium">{t(item.title)}</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t(item.body)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>Smart Panchayat · Gram Panchayat Management & Decision Support Platform</p>
          <p>Demonstration context: Alandi Gram Panchayat, Pune, Maharashtra</p>
        </div>
      </footer>
    </div>
  );
}

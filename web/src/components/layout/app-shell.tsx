import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Bell,
  BrainCircuit,
  CalendarClock,
  ChevronDown,
  ClipboardList,
  FileText,
  Home,
  Landmark,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Moon,
  PlusCircle,
  Settings,
  Sun,
  UserRound,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { LANGUAGES, useI18n, type Language } from "../../lib/i18n";
import { useTheme } from "../../lib/theme";
import { cn } from "../../lib/utils";
import { GlobalSearch } from "./global-search";

interface NavItem {
  to: string;
  key: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const residentNav: NavItem[] = [
  { to: "/app", key: "nav.overview", icon: LayoutDashboard, end: true },
  { to: "/app/household", key: "nav.household", icon: Home, end: true },
  { to: "/app/household/members", key: "nav.members", icon: Users },
  { to: "/app/issues", key: "nav.myIssues", icon: ClipboardList, end: true },
  { to: "/app/issues/new", key: "nav.newIssue", icon: PlusCircle },
  { to: "/app/schemes", key: "nav.schemes", icon: Landmark },
  { to: "/app/notifications", key: "nav.notifications", icon: Bell },
  { to: "/app/profile", key: "nav.profile", icon: UserRound },
];

const adminNav: NavItem[] = [
  { to: "/admin", key: "nav.dashboard", icon: LayoutDashboard, end: true },
  { to: "/admin/households", key: "nav.households", icon: Home },
  { to: "/admin/grievances", key: "nav.grievances", icon: ClipboardList },
  { to: "/admin/decision-support", key: "nav.decisionSupport", icon: BrainCircuit },
  { to: "/admin/schemes", key: "nav.schemes", icon: Landmark },
  { to: "/admin/wards", key: "nav.wards", icon: Map },
  { to: "/admin/planning", key: "nav.planning", icon: CalendarClock },
  { to: "/admin/gram-sabha", key: "nav.gramSabha", icon: UsersRound },
  { to: "/admin/reports", key: "nav.reports", icon: FileText },
  { to: "/admin/administration", key: "nav.administration", icon: Settings },
];

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function sidebarLinkClass({ isActive }: { isActive: boolean }) {
  return cn(
    "group flex items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium transition-colors",
    isActive
      ? "bg-sidebar-active text-white"
      : "text-sidebar-foreground/80 hover:bg-white/5 hover:text-white",
  );
}

export function AppShell() {
  const { user, isAdmin, logout } = useAuth();
  const { t, lang, setLang } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = original;
    };
  }, [mobileOpen]);

  const nav = isAdmin ? adminNav : residentNav;
  const activeItem =
    nav.find((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to))) ?? nav[0];

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const sidebar = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center gap-2.5 border-b border-white/10 px-4">
        <div className="flex h-8 w-8 items-center justify-center rounded bg-white/10 text-[11px] font-bold tracking-wide text-white">
          SP
        </div>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold leading-tight text-white">Smart Panchayat</p>
          <p className="truncate text-[10px] uppercase tracking-wider text-sidebar-muted">
            {isAdmin ? t("portal.admin") : t("portal.resident")}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="ml-auto rounded p-1 text-sidebar-muted hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Primary" className="scrollbar-thin flex-1 overflow-y-auto px-2 py-3">
        <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-sidebar-muted">
          {isAdmin ? "Administration" : "Resident services"}
        </p>
        <ul className="space-y-0.5">
          {nav.map((item) => (
            <li key={item.to}>
              <NavLink to={item.to} end={item.end} className={sidebarLinkClass}>
                <item.icon className="h-4 w-4 shrink-0 opacity-80" />
                <span className="truncate">{t(item.key)}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="rounded-md bg-white/5 px-3 py-2.5">
          <p className="text-[11px] font-semibold text-white">Alandi Gram Panchayat</p>
          <p className="mt-0.5 text-[10px] text-sidebar-muted">Pune, Maharashtra · 6 wards</p>
        </div>
        <p className="mt-2 px-1 text-[10px] text-sidebar-muted">
          Smart Panchayat v1.0 · Demonstration deployment
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">{sidebar}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="absolute inset-0 bg-[#050b14]/60"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-64 shadow-xl">{sidebar}</div>
        </div>
      )}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-card/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-card/80 sm:px-6">
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{t(activeItem.key)}</p>
            <p className="hidden truncate text-[11px] text-muted-foreground sm:block">
              {isAdmin ? "Panchayat administration workspace" : "Resident self-service portal"}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {isAdmin && <GlobalSearch />}

            <label className="sr-only" htmlFor="language-select">
              {t("common.language")}
            </label>
            <select
              id="language-select"
              value={lang}
              onChange={(event) => setLang(event.target.value as Language)}
              className="h-8 rounded-md border border-border bg-card px-2 text-xs text-foreground"
            >
              {LANGUAGES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  className="ml-1 flex items-center gap-2 rounded-md border border-border bg-card py-1 pl-1 pr-2 text-left transition-colors hover:bg-muted"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded bg-secondary text-[11px] font-semibold text-secondary-foreground">
                    {initials(user?.full_name || "User")}
                  </span>
                  <span className="hidden min-w-0 sm:block">
                    <span className="block max-w-[9rem] truncate text-xs font-medium">{user?.full_name}</span>
                    <span className="block max-w-[9rem] truncate text-[10px] text-muted-foreground">{user?.role}</span>
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={6}
                  className="z-50 w-60 rounded-md border border-border bg-card p-1 shadow-lg"
                >
                  <div className="px-2 py-2">
                    <p className="truncate text-sm font-medium">{user?.full_name}</p>
                    <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
                    <p className="mt-1 text-[11px] font-medium text-primary">{user?.role}</p>
                  </div>
                  <DropdownMenu.Separator className="my-1 h-px bg-border" />
                  <DropdownMenu.Item
                    onSelect={() => navigate(isAdmin ? "/admin/administration" : "/app/profile")}
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-muted"
                  >
                    <UserRound className="h-3.5 w-3.5" />
                    {t("nav.profile")}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    onSelect={handleLogout}
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-destructive outline-none data-[highlighted]:bg-muted"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {t("nav.signOut")}
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

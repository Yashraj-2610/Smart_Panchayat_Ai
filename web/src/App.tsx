import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/app-shell";
import { ProtectedRoute } from "./components/layout/protected-route";

// Route-level code splitting keeps the first load small. Each page is fetched
// only when the user opens it.
const Landing = lazy(() => import("./pages/landing").then((m) => ({ default: m.Landing })));
const Login = lazy(() => import("./pages/login").then((m) => ({ default: m.Login })));
const Register = lazy(() => import("./pages/register").then((m) => ({ default: m.Register })));
const NotFound = lazy(() => import("./pages/not-found").then((m) => ({ default: m.NotFound })));

const AdminDashboard = lazy(() =>
  import("./pages/admin/dashboard").then((m) => ({ default: m.AdminDashboard })),
);
const Administration = lazy(() =>
  import("./pages/admin/administration").then((m) => ({ default: m.Administration })),
);
const DecisionSupport = lazy(() =>
  import("./pages/admin/decision-support").then((m) => ({ default: m.DecisionSupport })),
);
const GramSabha = lazy(() =>
  import("./pages/admin/gram-sabha").then((m) => ({ default: m.GramSabha })),
);
const GrievanceDetail = lazy(() =>
  import("./pages/admin/grievance-detail").then((m) => ({ default: m.GrievanceDetail })),
);
const Grievances = lazy(() =>
  import("./pages/admin/grievances").then((m) => ({ default: m.Grievances })),
);
const HouseholdDetail = lazy(() =>
  import("./pages/admin/household-detail").then((m) => ({ default: m.HouseholdDetail })),
);
const Households = lazy(() =>
  import("./pages/admin/households").then((m) => ({ default: m.Households })),
);
const Planning = lazy(() => import("./pages/admin/planning").then((m) => ({ default: m.Planning })));
const Reports = lazy(() => import("./pages/admin/reports").then((m) => ({ default: m.Reports })));
const AdminSchemes = lazy(() =>
  import("./pages/admin/schemes").then((m) => ({ default: m.AdminSchemes })),
);
const Wards = lazy(() => import("./pages/admin/wards").then((m) => ({ default: m.Wards })));

const ResidentDashboard = lazy(() =>
  import("./pages/resident/dashboard").then((m) => ({ default: m.ResidentDashboard })),
);
const HouseholdPage = lazy(() =>
  import("./pages/resident/household").then((m) => ({ default: m.HouseholdPage })),
);
const MembersPage = lazy(() =>
  import("./pages/resident/members").then((m) => ({ default: m.MembersPage })),
);
const MyIssues = lazy(() =>
  import("./pages/resident/issues").then((m) => ({ default: m.MyIssues })),
);
const NewIssue = lazy(() =>
  import("./pages/resident/new-issue").then((m) => ({ default: m.NewIssue })),
);
const Notifications = lazy(() =>
  import("./pages/resident/notifications").then((m) => ({ default: m.Notifications })),
);
const Profile = lazy(() => import("./pages/resident/profile").then((m) => ({ default: m.Profile })));
const ResidentSchemes = lazy(() =>
  import("./pages/resident/schemes").then((m) => ({ default: m.ResidentSchemes })),
);

function RouteFallback() {
  return (
    <div className="grid min-h-screen place-items-center text-sm text-slate-500" role="status">
      Loading…
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/app" element={<AppShell />}>
            <Route index element={<ResidentDashboard />} />
            <Route path="household" element={<HouseholdPage />} />
            <Route path="household/members" element={<MembersPage />} />
            <Route path="issues" element={<MyIssues />} />
            <Route path="issues/new" element={<NewIssue />} />
            <Route path="schemes" element={<ResidentSchemes />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="profile" element={<Profile />} />
          </Route>
        </Route>

        <Route element={<ProtectedRoute admin />}>
          <Route path="/admin" element={<AppShell />}>
            <Route index element={<AdminDashboard />} />
            <Route path="households" element={<Households />} />
            <Route path="households/:id" element={<HouseholdDetail />} />
            <Route path="grievances" element={<Grievances />} />
            <Route path="grievances/:id" element={<GrievanceDetail />} />
            <Route path="decision-support" element={<DecisionSupport />} />
            <Route path="schemes" element={<AdminSchemes />} />
            <Route path="wards" element={<Wards />} />
            <Route path="planning" element={<Planning />} />
            <Route path="gram-sabha" element={<GramSabha />} />
            <Route path="reports" element={<Reports />} />
            <Route path="administration" element={<Administration />} />
          </Route>
        </Route>

        <Route path="/404" element={<NotFound />} />
        <Route path="*" element={<Navigate to="/404" replace />} />
      </Routes>
    </Suspense>
  );
}

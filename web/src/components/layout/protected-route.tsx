import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { InlineLoading } from "../states";

export function ProtectedRoute({ admin = false }: { admin?: boolean }) {
  const { user, loading, isAdmin } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <InlineLoading />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (admin && !isAdmin) {
    return <Navigate to="/app" replace />;
  }

  if (!admin && isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  return <Outlet />;
}

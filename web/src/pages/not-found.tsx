import { Link } from "react-router-dom";
import { Button } from "../components/ui/button";

export function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Error 404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        The page you requested does not exist, or you do not have access to it.
      </p>
      <Button asChild className="mt-6">
        <Link to="/">Return to home</Link>
      </Button>
    </div>
  );
}

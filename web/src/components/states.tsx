import { AlertTriangle, Inbox, RefreshCw } from "lucide-react";
import { Button } from "./ui/button";
import { useI18n } from "../lib/i18n";
import { cn } from "../lib/utils";

export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
        {icon ?? <Inbox className="h-5 w-5" />}
      </div>
      <p className="text-sm font-medium">{title ?? t("empty.title")}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description ?? t("empty.hint")}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  className,
}: {
  message?: string;
  onRetry?: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-[#f3cdca] bg-[#fdeceb] text-destructive dark:border-[#4c2723] dark:bg-[#2d1614]">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <p className="text-sm font-medium">{t("error.title")}</p>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{message ?? t("error.hint")}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" />
          {t("common.retry")}
        </Button>
      )}
    </div>
  );
}

export function InlineLoading({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-primary" />
      {label ?? t("common.loading")}
    </div>
  );
}

import type { ReactNode } from "react";
import { Card } from "./ui/card";
import { cn } from "../lib/utils";

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  tone?: "default" | "positive" | "warning" | "critical";
}) {
  const toneClass = {
    default: "text-primary bg-secondary",
    positive: "text-success bg-[#e6f4ee] dark:bg-[#0d2a22]",
    warning: "text-warning bg-[#fdf3e3] dark:bg-[#2c2113]",
    critical: "text-destructive bg-[#fdeceb] dark:bg-[#2d1614]",
  }[tone];

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
          {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
        {icon && (
          <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-md", toneClass)}>
            {icon}
          </span>
        )}
      </div>
    </Card>
  );
}

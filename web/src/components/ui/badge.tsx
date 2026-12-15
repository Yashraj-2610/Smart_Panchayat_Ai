import type { HTMLAttributes } from "react";
import { cn } from "../../lib/utils";

type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "accent";

const tones: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground border-border",
  info: "bg-[#e8f0f8] text-[#16456b] border-[#c3d8ea] dark:bg-[#12283d] dark:text-[#9dc6e4] dark:border-[#1f3c57]",
  success:
    "bg-[#e6f4ee] text-[#0f6b4c] border-[#bfe3d3] dark:bg-[#0d2a22] dark:text-[#6fd3ac] dark:border-[#1c473a]",
  warning:
    "bg-[#fdf3e3] text-[#8a4b06] border-[#f0dcbb] dark:bg-[#2c2113] dark:text-[#e6b877] dark:border-[#4a3720]",
  danger:
    "bg-[#fdeceb] text-[#9c1c13] border-[#f3cdca] dark:bg-[#2d1614] dark:text-[#f0978d] dark:border-[#4c2723]",
  accent:
    "bg-[#e6f3f1] text-[#0b5d57] border-[#bde0da] dark:bg-[#0e2a28] dark:text-[#6fd0c6] dark:border-[#1d4642]",
};

export function Badge({
  tone = "neutral",
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium leading-5",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}

const STATUS_TONES: Record<string, Tone> = {
  submitted: "info",
  "under review": "warning",
  "in progress": "accent",
  resolved: "success",
  rejected: "danger",
};

const PRIORITY_TONES: Record<string, Tone> = {
  low: "neutral",
  medium: "info",
  high: "warning",
  critical: "danger",
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={STATUS_TONES[status.toLowerCase()] ?? "neutral"}>{status}</Badge>;
}

export function PriorityBadge({ priority }: { priority: string }) {
  return <Badge tone={PRIORITY_TONES[priority.toLowerCase()] ?? "neutral"}>{priority}</Badge>;
}

export function SeverityBadge({ severity }: { severity: string }) {
  return <Badge tone={PRIORITY_TONES[severity.toLowerCase()] ?? "neutral"}>{severity}</Badge>;
}

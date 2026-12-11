import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = "default",
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "accent" | "success" | "warning" | "danger";
}) {
  const toneClasses = {
    default: "text-ink-secondary",
    accent: "text-brand-accent",
    success: "text-success",
    warning: "text-warning",
    danger: "text-destructive",
  } as const;

  return (
    <div className="relative overflow-hidden rounded-lg border border-border bg-card p-space-8">
      <div className="flex items-start justify-between gap-space-6">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-tertiary">
          {label}
        </p>
        <span className="inline-flex size-8 items-center justify-center rounded-sm border border-border bg-surface-base/50">
          <Icon aria-hidden="true" className={cn("size-4", toneClasses[tone])} />
        </span>
      </div>
      <p className="mt-space-7 break-words text-4xl font-semibold tracking-tight text-ink-secondary">
        {value}
      </p>
      {hint ? <p className="mt-space-3 text-xs leading-relaxed text-ink-tertiary">{hint}</p> : null}
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-x-0 bottom-0 h-px",
          tone === "accent" && "bg-brand-accent/60",
          tone === "success" && "bg-success/50",
          tone === "warning" && "bg-warning/50",
          tone === "danger" && "bg-destructive/50",
          tone === "default" && "bg-border",
        )}
      />
    </div>
  );
}

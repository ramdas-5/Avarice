import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-space-6 px-space-8 py-12 text-center", className)}>
      <span className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-surface-raised text-brand-accent">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <div className="flex max-w-sm flex-col gap-space-3">
        <p className="text-2xl font-semibold text-ink-secondary">{title}</p>
        {description ? (
          <p className="text-sm leading-relaxed text-ink-tertiary">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

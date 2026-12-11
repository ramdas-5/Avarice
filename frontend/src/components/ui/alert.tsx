import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";

import { cn } from "@/lib/utils";

type AlertVariant = "info" | "success" | "warning" | "error";

const STYLES: Record<AlertVariant, { container: string; icon: typeof Info }> = {
  info: { container: "border-brand-accent/30 bg-brand-accent/5 text-ink-secondary", icon: Info },
  success: { container: "border-success/30 bg-success/5 text-ink-secondary", icon: CheckCircle2 },
  warning: { container: "border-warning/30 bg-warning/5 text-ink-secondary", icon: AlertTriangle },
  error: { container: "border-destructive/40 bg-destructive/5 text-ink-secondary", icon: XCircle },
};

export function Alert({
  variant = "info",
  title,
  children,
  className,
  action,
}: {
  variant?: AlertVariant;
  title?: string;
  children?: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  const { container, icon: Icon } = STYLES[variant];
  const iconColor =
    variant === "success"
      ? "text-success"
      : variant === "warning"
        ? "text-warning"
        : variant === "error"
          ? "text-destructive"
          : "text-brand-accent";

  return (
    <div role="alert" className={cn("flex items-start gap-space-6 rounded-md border p-space-8", container, className)}>
      <Icon aria-hidden="true" className={cn("mt-space-1 size-4 shrink-0", iconColor)} />
      <div className="min-w-0 flex-1">
        {title ? <p className="text-sm font-semibold text-ink-secondary">{title}</p> : null}
        {children ? (
          <div className={cn("text-sm leading-relaxed text-ink-tertiary", title && "mt-space-3")}>
            {children}
          </div>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

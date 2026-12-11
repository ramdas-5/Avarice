import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex size-8 items-center justify-center overflow-hidden rounded-md bg-brand-accent text-primary-foreground shadow-1",
        className,
      )}
    >
      <span className="text-sm font-bold tracking-tight">A</span>
      <span className="absolute inset-x-0 bottom-0 h-1/3 bg-black/20" />
    </span>
  );
}

export function Brand({
  to = "/dashboard",
  compact = false,
}: {
  to?: string;
  compact?: boolean;
}) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-space-6 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <BrandMark />
      {!compact ? (
        <span className="flex flex-col leading-none">
          <span className="text-sm font-semibold tracking-tight text-ink-secondary">
            Avarice <span className="text-brand-accent">2.O</span>
          </span>
          <span className="mt-space-2 text-[10px] uppercase tracking-[0.22em] text-ink-tertiary">
            Banking console
          </span>
        </span>
      ) : null}
    </Link>
  );
}

export function BrandFooter() {
  return (
    <p className="text-[10px] leading-relaxed text-ink-tertiary/80">
      Provisioned access only. Every action is audited.
    </p>
  );
}

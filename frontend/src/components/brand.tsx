import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <img
      src="/logo_png.png"
      alt=""
      aria-hidden="true"
      className={cn("size-8 rounded-md", className)}
    />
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
          <span className="mt-space-2 text-xs uppercase tracking-[0.22em] text-ink-tertiary">
            Banking console
          </span>
        </span>
      ) : null}
    </Link>
  );
}

export function BrandFooter() {
  return (
    <p className="text-xs leading-relaxed text-ink-tertiary">
      Provisioned access only. Every action is audited.
    </p>
  );
}

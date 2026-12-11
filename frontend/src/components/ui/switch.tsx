import { cn } from "@/lib/utils";

export function Switch({
  checked,
  onCheckedChange,
  disabled,
  label,
  description,
  id,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
  description?: string;
  id?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-space-8">
      <div className="flex flex-col gap-space-3">
        <span id={id ? `${id}-label` : undefined} className="text-sm font-semibold text-ink-secondary">
          {label}
        </span>
        {description ? (
          <span className="text-xs leading-relaxed text-ink-tertiary">{description}</span>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        id={id}
        aria-checked={checked}
        aria-labelledby={id ? `${id}-label` : undefined}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-fast",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          "disabled:cursor-not-allowed disabled:opacity-50",
          checked ? "border-brand-accent bg-brand-accent" : "border-border bg-surface-muted/10",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "inline-block size-4 rounded-full bg-surface-muted shadow-sm transition-transform duration-fast",
            checked ? "translate-x-[22px] bg-surface-base" : "translate-x-1",
          )}
        />
      </button>
    </div>
  );
}

import { Compass, Home } from "lucide-react";
import { Link } from "react-router-dom";

import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10 text-foreground">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 app-atmosphere" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 surface-grid opacity-60" />
      <div className="relative z-10 flex w-full max-w-md flex-col items-start gap-space-8 rounded-xl border border-border bg-card/90 p-space-8 shadow-1 backdrop-blur">
        <div className="flex items-center gap-space-6">
          <BrandMark />
          <span className="inline-flex items-center gap-space-3 rounded-sm border border-brand-accent/30 bg-brand-accent/10 px-space-6 py-space-3 text-xs font-semibold uppercase tracking-[0.14em] text-brand-accent">
            <Compass aria-hidden="true" className="size-3.5" />
            404
          </span>
        </div>
        <div className="flex flex-col gap-space-3">
          <h1 className="text-4xl font-semibold tracking-tight text-ink-secondary">
            Route not found
          </h1>
          <p className="text-sm leading-relaxed text-ink-tertiary">
            The page you requested does not exist in this console. Return to your workspace to
            continue.
          </p>
        </div>
        <Button asChild>
          <Link to="/">
            <Home aria-hidden="true" className="size-4" />
            Back to dashboard
          </Link>
        </Button>
      </div>
    </main>
  );
}

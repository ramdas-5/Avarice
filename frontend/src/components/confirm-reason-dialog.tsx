import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api";

export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  placeholder,
  tone = "default",
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  placeholder: string;
  tone?: "default" | "danger";
  onSubmit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReason("");
    setError(null);
  }, [open]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reason.trim().length < 3) {
      setError("Provide a reason of at least 3 characters.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(reason.trim());
      onOpenChange(false);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "The action could not be completed.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      tone={tone === "danger" ? "danger" : "default"}
      size="sm"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="reason-form"
            variant={tone === "danger" ? "destructive" : "default"}
            loading={submitting}
          >
            {submitting ? "Working…" : confirmLabel}
          </Button>
        </>
      }
    >
      <form id="reason-form" onSubmit={handleSubmit} className="flex flex-col gap-space-7">
        {error ? (
          <Alert variant="error" title="Action failed">
            {error}
          </Alert>
        ) : null}
        <div className="flex flex-col gap-space-4">
          <Label htmlFor="reason">Reason</Label>
          <Textarea
            id="reason"
            autoFocus
            required
            minLength={3}
            maxLength={500}
            rows={4}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={placeholder}
          />
          <p className="flex items-center gap-space-3 text-[11px] text-ink-tertiary">
            <AlertTriangle aria-hidden="true" className="size-3.5" />
            This reason is written to the immutable audit log.
          </p>
        </div>
      </form>
    </Dialog>
  );
}

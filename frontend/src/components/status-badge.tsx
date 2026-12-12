import { Badge, type BadgeProps } from "@/components/ui/badge";
import { humanize } from "@/lib/utils";

const TONES: Record<string, BadgeProps["variant"]> = {
  ACTIVE: "success",
  COMPLETED: "success",
  VERIFIED: "success",
  PENDING: "warning",
  FROZEN: "warning",
  SUBMITTED: "warning",
  STAFF_APPROVED: "accent",
  MANAGER_APPROVED: "accent",
  APPROVED: "success",
  CANCELLED: "secondary",
  REVERSED: "accent",
  FAILED: "danger",
  REJECTED: "danger",
  CLOSED: "danger",
  ADMIN: "accent",
  MANAGER: "success",
  STAFF: "outline",
  CONSUMER: "secondary",
  SAVINGS: "accent",
  CHECKING: "secondary",
  DEPOSIT: "success",
  WITHDRAWAL: "warning",
  TRANSFER: "accent",
  SUSPENDED: "danger",
};

export function StatusBadge({ value }: { value: string }) {
  return <Badge variant={TONES[value] ?? "outline"}>{humanize(value)}</Badge>;
}

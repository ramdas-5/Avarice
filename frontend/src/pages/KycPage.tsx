import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileCheck2, RefreshCw, ShieldCheck, XCircle } from "lucide-react";

import { ReasonDialog } from "@/components/confirm-reason-dialog";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { ApiError, describeApiError, kycApi } from "@/lib/api";
import type { KycDocument, KycDocumentType } from "@/lib/types";
import { formatDateTime, humanize } from "@/lib/utils";

const DOCUMENT_TYPES: KycDocumentType[] = [
  "PASSPORT",
  "NATIONAL_ID",
  "DRIVING_LICENSE",
  "UTILITY_BILL",
  "OTHER",
];

export default function KycPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const isConsumer = user?.role === "CONSUMER";
  const isOfficer = Boolean(user && user.role !== "CONSUMER");

  const [submitOpen, setSubmitOpen] = useState(false);
  const [documentType, setDocumentType] = useState<KycDocumentType>("PASSPORT");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<KycDocument | null>(null);

  const query = useQuery({
    queryKey: ["kyc-documents"],
    queryFn: () => kycApi.list({ page_size: 50 }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["kyc-documents"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      queryClient.invalidateQueries({ queryKey: ["auth"] }),
    ]);
  }

  async function submit() {
    if (reference.trim().length < 3) {
      setError("Enter the document number or file reference.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await kycApi.submit({
        document_type: documentType,
        document_reference: reference.trim(),
      });
      toast({
        title: "Document submitted",
        description: "An officer will verify it shortly.",
        variant: "success",
      });
      await invalidate();
      setSubmitOpen(false);
      setReference("");
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Submission failed.");
    } finally {
      setSaving(false);
    }
  }

  async function verify(document: KycDocument) {
    try {
      await kycApi.decide(document.id, "VERIFIED");
      toast({
        title: "Document verified",
        description: "The customer's KYC status is now verified.",
        variant: "success",
      });
      await invalidate();
    } catch (caught) {
      toast({
        title: "Verification failed",
        description: caught instanceof ApiError ? describeApiError(caught) : "Try again later.",
        variant: "error",
      });
    }
  }

  async function reject(reason: string) {
    if (!rejectTarget) return;
    await kycApi.decide(rejectTarget.id, "REJECTED", reason);
    toast({
      title: "Document rejected",
      description: "The customer was notified and can resubmit.",
      variant: "warning",
    });
    await invalidate();
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Identity"
        title="KYC verification"
        description={
          isConsumer
            ? "Submit identity documents for verification. Verified customers can open accounts, move money, and use lending and deposit products."
            : "Verify customer identity documents. Approving a document marks the customer as KYC verified and unlocks financial products."
        }
        actions={
          <div className="flex flex-wrap items-center gap-space-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => query.refetch()}
              loading={query.isFetching}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh
            </Button>
            {isConsumer ? (
              <Button
                size="sm"
                onClick={() => setSubmitOpen(true)}
                disabled={user?.kyc_status === "VERIFIED"}
              >
                <FileCheck2 aria-hidden="true" className="size-4" />
                Submit document
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-space-6 rounded-lg border border-border bg-card p-space-8">
        <StatusBadge value={user?.kyc_status ?? "PENDING"} />
        <p className="text-sm text-ink-tertiary">
          {user?.kyc_status === "VERIFIED"
            ? "Your identity is verified."
            : isConsumer
              ? "Your identity is not verified yet. Submit a government-issued document below."
              : "Review pending documents below and verify or reject each one."}
        </p>
      </div>

      {query.isError ? (
        <Alert variant="error" title="Documents unavailable">
          The document list could not be loaded.
        </Alert>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <caption className="sr-only">KYC documents</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Document</TableHead>
                {!isConsumer ? <TableHead>Customer</TableHead> : null}
                <TableHead>Reference</TableHead>
                <TableHead>Submitted</TableHead>
                <TableHead>Status</TableHead>
                {isOfficer ? <TableHead>Decision</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(query.data?.items ?? []).map((document) => (
                <TableRow key={document.id}>
                  <TableCell className="text-sm">{humanize(document.document_type)}</TableCell>
                  {!isConsumer ? (
                    <TableCell className="text-sm">
                      {document.consumer?.full_name ?? "—"}
                    </TableCell>
                  ) : null}
                  <TableCell className="font-mono text-xs">
                    {document.document_reference}
                  </TableCell>
                  <TableCell className="text-xs">
                    {formatDateTime(document.created_at)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={document.verification_status} />
                  </TableCell>
                  {isOfficer ? (
                    <TableCell>
                      {document.verification_status === "PENDING" ? (
                        <div className="flex flex-wrap justify-end gap-space-3">
                          <Button size="sm" variant="success" onClick={() => verify(document)}>
                            <CheckCircle2 aria-hidden="true" className="size-3.5" />
                            Verify
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setRejectTarget(document)}
                          >
                            <XCircle aria-hidden="true" className="size-3.5" />
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-ink-tertiary">
                          {document.reviewer_note ?? "Decided"}
                        </span>
                      )}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
              {(query.data?.items ?? []).length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={isOfficer ? 6 : isConsumer ? 4 : 5}
                    className="text-center text-sm text-ink-tertiary"
                  >
                    {query.isLoading ? "Loading documents…" : "No documents submitted yet."}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog
        open={submitOpen}
        onOpenChange={setSubmitOpen}
        title="Submit a KYC document"
        description="Files are referenced by number in this simulated environment; no upload is required."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setSubmitOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={submit} loading={saving}>
              <ShieldCheck aria-hidden="true" className="size-4" />
              Submit
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-space-7">
          {error ? (
            <Alert variant="error" title="Not submitted">
              {error}
            </Alert>
          ) : null}
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="kyc-type">Document type</Label>
            <Select
              id="kyc-type"
              value={documentType}
              onChange={(event) => setDocumentType(event.target.value as KycDocumentType)}
            >
              {DOCUMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {humanize(type)}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-space-4">
            <Label htmlFor="kyc-reference">Document number</Label>
            <Input
              id="kyc-reference"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              maxLength={120}
              placeholder="P1234567"
            />
          </div>
        </div>
      </Dialog>

      <ReasonDialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null);
        }}
        title="Reject this document"
        description="The customer is notified and can submit a replacement."
        confirmLabel="Reject document"
        placeholder="Explain what is wrong with the document…"
        tone="danger"
        onSubmit={reject}
      />
    </div>
  );
}

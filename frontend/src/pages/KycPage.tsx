import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Eye,
  FileCheck2,
  FileUp,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";

import { ReasonDialog } from "@/components/confirm-reason-dialog";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { KycAgreement } from "@/components/kyc/kyc-agreement";
import { KycDocumentPreview } from "@/components/kyc/kyc-document-preview";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import type {
  KycApplication,
  KycApplicationStatus,
  KycDocument,
  KycDocumentType,
  KycGender,
  KycSourceOfFunds,
} from "@/lib/types";
import { cn, formatDate, formatDateTime, humanize } from "@/lib/utils";

const REQUIRED_DOCUMENTS: KycDocumentType[] = [
  "AADHAAR_CARD",
  "PAN_CARD",
  "RESIDENTIAL_CERTIFICATE",
];
const OPTIONAL_DOCUMENTS: KycDocumentType[] = [
  "PASSPORT",
  "DRIVING_LICENSE",
  "UTILITY_BILL",
  "OTHER",
];

const DOCUMENT_LABELS: Record<string, string> = {
  AADHAAR_CARD: "Aadhaar card",
  PAN_CARD: "PAN card",
  RESIDENTIAL_CERTIFICATE: "Residential certificate",
  PASSPORT: "Passport",
  NATIONAL_ID: "National ID",
  DRIVING_LICENSE: "Driving licence",
  UTILITY_BILL: "Utility bill",
  OTHER: "Other document",
};

const GENDERS: KycGender[] = ["MALE", "FEMALE", "OTHER"];
const SOURCES: KycSourceOfFunds[] = ["SALARY", "BUSINESS", "INVESTMENT", "FAMILY", "OTHER"];
const ACCEPTED_FILES = ".pdf,.jpg,.jpeg,.png,.webp";

function documentLabel(type: KycDocumentType): string {
  return DOCUMENT_LABELS[type] ?? humanize(type);
}

type DetailsForm = {
  full_name: string;
  date_of_birth: string;
  gender: KycGender;
  father_name: string;
  phone: string;
  address_line1: string;
  address_line2: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  occupation: string;
  annual_income: string;
  source_of_funds: KycSourceOfFunds;
  pan_number: string;
  aadhaar_number: string;
};

function emptyForm(fullName: string, phone: string): DetailsForm {
  return {
    full_name: fullName,
    date_of_birth: "",
    gender: "MALE",
    father_name: "",
    phone,
    address_line1: "",
    address_line2: "",
    city: "",
    state: "",
    postal_code: "",
    country: "India",
    occupation: "",
    annual_income: "",
    source_of_funds: "SALARY",
    pan_number: "",
    aadhaar_number: "",
  };
}

function formFromApplication(
  application: KycApplication,
  fallback: { full_name: string; phone: string },
): DetailsForm {
  return {
    full_name: application.full_name ?? fallback.full_name,
    date_of_birth: application.date_of_birth ?? "",
    gender: (application.gender as KycGender | undefined) ?? "MALE",
    father_name: application.father_name ?? "",
    phone: application.phone ?? fallback.phone,
    address_line1: application.address_line1 ?? "",
    address_line2: application.address_line2 ?? "",
    city: application.city ?? "",
    state: application.state ?? "",
    postal_code: application.postal_code ?? "",
    country: application.country ?? "India",
    occupation: application.occupation ?? "",
    annual_income: application.annual_income ? String(application.annual_income) : "",
    source_of_funds: (application.source_of_funds as KycSourceOfFunds | undefined) ?? "SALARY",
    pan_number: application.pan_number ?? "",
    aadhaar_number: application.aadhaar_number ?? "",
  };
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex flex-col gap-space-2">
      <span className="text-xs uppercase tracking-wide text-ink-tertiary">{label}</span>
      <span className="text-sm text-ink-secondary">{value || "—"}</span>
    </div>
  );
}

function StepIndicator({ step }: { step: 1 | 2 | 3 }) {
  const steps: Array<{ number: 1 | 2 | 3; label: string }> = [
    { number: 1, label: "Personal details" },
    { number: 2, label: "Documents" },
    { number: 3, label: "Agreement" },
  ];
  return (
    <ol className="flex flex-col gap-space-4 sm:flex-row sm:items-center sm:gap-space-7">
      {steps.map((item) => {
        const done = step > item.number;
        const active = step === item.number;
        return (
          <li key={item.number} className="flex items-center gap-space-4">
            <span
              className={cn(
                "flex size-8 items-center justify-center rounded-full border text-xs font-semibold",
                done && "border-success/40 bg-success/10 text-success",
                active && "border-brand-accent bg-brand-accent/10 text-brand-accent",
                !done && !active && "border-border text-ink-tertiary",
              )}
            >
              {done ? <CheckCircle2 aria-hidden="true" className="size-4" /> : item.number}
            </span>
            <span
              className={cn(
                "text-sm",
                active ? "font-semibold text-ink-secondary" : "text-ink-tertiary",
              )}
            >
              {item.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function DocumentRow({
  document,
  documentType,
  onView,
}: {
  document: KycDocument;
  documentType: KycDocumentType;
  onView: (document: KycDocument) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-space-4 rounded-md border border-border bg-surface-muted p-space-6">
      <div className="flex min-w-0 flex-col gap-space-2">
        <span className="text-sm font-semibold text-ink-secondary">{documentLabel(documentType)}</span>
        <span className="truncate text-xs text-ink-tertiary">
          {document.file_name ?? "No file"} · {formatDateTime(document.created_at)}
        </span>
      </div>
      <div className="flex items-center gap-space-4">
        <StatusBadge value={document.verification_status} />
        <Button size="sm" variant="outline" onClick={() => onView(document)}>
          <Eye aria-hidden="true" className="size-3.5" />
          View
        </Button>
      </div>
    </div>
  );
}

function ApplicationSummary({ application }: { application: KycApplication }) {
  return (
    <div className="grid gap-space-6 sm:grid-cols-2">
      <Field label="Full name" value={application.full_name} />
      <Field label="Date of birth" value={application.date_of_birth ? formatDate(application.date_of_birth) : null} />
      <Field label="Gender" value={application.gender ? humanize(application.gender) : null} />
      <Field label="Father's name" value={application.father_name} />
      <Field label="Phone" value={application.phone} />
      <Field label="PAN" value={application.pan_number} />
      <Field label="Aadhaar" value={application.aadhaar_number} />
      <Field label="Occupation" value={application.occupation} />
      <Field label="Annual income" value={application.annual_income ? String(application.annual_income) : null} />
      <Field
        label="Source of funds"
        value={application.source_of_funds ? humanize(application.source_of_funds) : null}
      />
      <Field
        label="Address"
        value={[application.address_line1, application.address_line2]
          .filter(Boolean)
          .join(", ")}
      />
      <Field
        label="City, state, PIN"
        value={[application.city, application.state, application.postal_code]
          .filter(Boolean)
          .join(", ")}
      />
      <Field label="Country" value={application.country} />
      <Field label="Submitted" value={application.submitted_at ? formatDateTime(application.submitted_at) : null} />
      <Field label="Signed by" value={application.declaration_name} />
      <Field
        label="Staff checked"
        value={
          application.staff_reviewed_at
            ? `${application.staff_reviewed_by?.full_name ?? "Staff"} · ${formatDateTime(application.staff_reviewed_at)}`
            : null
        }
      />
      <Field label="Staff note" value={application.staff_note} />
      <Field
        label="Manager decision"
        value={
          application.reviewed_at
            ? `${application.reviewed_by?.full_name ?? "Manager"} · ${formatDateTime(application.reviewed_at)}`
            : null
        }
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Customer: three-step form
// ---------------------------------------------------------------------------
function ConsumerKyc() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState<DetailsForm>(emptyForm(user?.full_name ?? "", user?.phone ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [savingDetails, setSavingDetails] = useState(false);
  const [uploading, setUploading] = useState<KycDocumentType | null>(null);
  const [previewDocument, setPreviewDocument] = useState<KycDocument | null>(null);
  const [declarationChecked, setDeclarationChecked] = useState(false);
  const [signature, setSignature] = useState(user?.full_name ?? "");
  const [submitting, setSubmitting] = useState(false);

  const query = useQuery({
    queryKey: ["kyc-application"],
    queryFn: () => kycApi.myApplication(),
  });

  const application = query.data ?? null;
  const verified = user?.kyc_status === "VERIFIED";
  const documents = application?.documents ?? [];
  const uploaded = new Set<KycDocumentType>(documents.map((item) => item.document_type));
  const missingRequired = REQUIRED_DOCUMENTS.filter((type) => !uploaded.has(type));
  const rejected = application?.status === "REJECTED" || user?.kyc_status === "REJECTED";
  const editable = !application || application.status === "DRAFT" || rejected;

  useEffect(() => {
    if (!query.data) return;
    const nextForm = formFromApplication(query.data, {
      full_name: user?.full_name ?? "",
      phone: user?.phone ?? "",
    });
    setForm(nextForm);
    setSignature((current) => current || nextForm.full_name);
  }, [query.data?.id, query.data?.updated_at, user?.full_name, user?.phone]);

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["kyc-application"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      queryClient.invalidateQueries({ queryKey: ["auth"] }),
    ]);
  }

  function update<K extends keyof DetailsForm>(key: K, value: DetailsForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function validateDetails(): string | null {
    const required: Array<[keyof DetailsForm, string]> = [
      ["full_name", "full name"],
      ["date_of_birth", "date of birth"],
      ["father_name", "father's name"],
      ["phone", "phone number"],
      ["address_line1", "address"],
      ["city", "city"],
      ["state", "state"],
      ["postal_code", "PIN code"],
      ["occupation", "occupation"],
      ["annual_income", "annual income"],
      ["pan_number", "PAN"],
      ["aadhaar_number", "Aadhaar number"],
    ];
    const blank = required.filter(([key]) => !String(form[key] ?? "").trim());
    if (blank.length > 0) {
      return `Fill in: ${blank.map(([, label]) => label).join(", ")}.`;
    }
    return null;
  }

  async function saveStepOne() {
    const problem = validateDetails();
    if (problem) {
      setError(problem);
      return;
    }
    setSavingDetails(true);
    setError(null);
    try {
      await kycApi.saveDetails({
        ...form,
        address_line2: form.address_line2.trim() || null,
        annual_income: form.annual_income.trim(),
      });
      await invalidate();
      setStep(2);
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Details were not saved.");
    } finally {
      setSavingDetails(false);
    }
  }

  async function uploadFile(type: KycDocumentType, file: File) {
    setUploading(type);
    setError(null);
    try {
      await kycApi.uploadDocument({ document_type: type, file });
      toast({ title: "Document uploaded", description: `${documentLabel(type)} is attached.`, variant: "success" });
      await invalidate();
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "The file was not uploaded.");
    } finally {
      setUploading(null);
    }
  }

  async function removeDocument(document: KycDocument) {
    try {
      await kycApi.deleteDocument(document.id);
      await invalidate();
      toast({ title: "Document removed", variant: "success" });
    } catch (caught) {
      toast({
        title: "Could not remove the document",
        description: caught instanceof ApiError ? describeApiError(caught) : "Try again later.",
        variant: "error",
      });
    }
  }

  async function submitApplication() {
    if (!declarationChecked) {
      setError("Tick the box to accept the agreement.");
      return;
    }
    if (signature.trim().length < 2) {
      setError("Type your full name as your signature.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await kycApi.submitApplication({
        declaration_accepted: true,
        declaration_name: signature.trim(),
      });
      await invalidate();
      toast({
        title: "KYC form submitted",
        description: "Staff and managers can now review your details and documents.",
        variant: "success",
      });
      setStep(1);
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function viewDocument(document: KycDocument) {
    setPreviewDocument(document);
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Identity"
        title="KYC verification"
        description="Complete three steps: your personal details, your documents, and the agreement. Staff and managers then review the form."
        actions={
          <Button variant="outline" size="sm" onClick={() => query.refetch()} loading={query.isFetching}>
            <RefreshCw aria-hidden="true" className="size-4" />
            Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-space-6 rounded-lg border border-border bg-card p-space-8">
        <StatusBadge value={user?.kyc_status ?? "PENDING"} />
        <p className="text-sm text-ink-tertiary">
          {user?.kyc_status === "VERIFIED"
            ? "Your identity is verified. All services are unlocked."
            : rejected
              ? application?.review_note
                ? `Your application was rejected: ${application.review_note}`
                : "Your application was rejected. Correct it and submit again."
              : application?.status === "SUBMITTED"
                ? "Your KYC form is under review. Staff and managers can see your details and documents."
                : application?.status === "STAFF_APPROVED"
                  ? "Staff checked your form. A manager will now give the last approval."
                  : "Your identity is not verified yet. Complete the three-step form below."}
        </p>
      </div>

      {query.isError ? (
        <Alert variant="error" title="KYC form unavailable">
          The form could not be loaded. Try again.
        </Alert>
      ) : null}

      {application && application.status !== "DRAFT" && !rejected ? (
        <Card>
          <CardHeader>
            <CardTitle>Your submitted application</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-space-7">
            <ApplicationSummary application={application} />
            <div className="flex flex-col gap-space-4">
              <span className="text-sm font-semibold text-ink-secondary">Documents</span>
              {documents.length === 0 ? (
                <p className="text-sm text-ink-tertiary">No documents attached.</p>
              ) : (
                documents.map((document) => (
                  <DocumentRow
                    key={document.id}
                    document={document}
                    documentType={document.document_type}
                    onView={viewDocument}
                  />
                ))
              )}
            </div>
            {application.review_note ? (
              <Alert variant={application.status === "VERIFIED" ? "success" : "warning"} title="Reviewer note">
                {application.review_note}
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      ) : verified ? (
        <Card>
          <CardContent className="flex items-start gap-space-6 p-space-8">
            <ShieldCheck aria-hidden="true" className="mt-space-1 size-5 text-success" />
            <p className="text-sm text-ink-tertiary">
              Your identity is verified. You do not need to submit the KYC form again.
            </p>
          </CardContent>
        </Card>
      ) : editable ? (
        <div className="flex flex-col gap-space-7">
          <StepIndicator step={step} />

          {error ? (
            <Alert variant="error" title="Not saved">
              {error}
            </Alert>
          ) : null}

          {step === 1 ? (
            <Card>
              <CardHeader>
                <CardTitle>Step 1 · Personal details</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-space-7">
                <div className="grid gap-space-7 sm:grid-cols-2">
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-full-name">Full name</Label>
                    <Input
                      id="kyc-full-name"
                      value={form.full_name}
                      maxLength={255}
                      onChange={(event) => update("full_name", event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-dob">Date of birth</Label>
                    <Input
                      id="kyc-dob"
                      type="date"
                      value={form.date_of_birth}
                      onChange={(event) => update("date_of_birth", event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-gender">Gender</Label>
                    <Select
                      id="kyc-gender"
                      value={form.gender}
                      onChange={(event) => update("gender", event.target.value as KycGender)}
                    >
                      {GENDERS.map((gender) => (
                        <option key={gender} value={gender}>
                          {humanize(gender)}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-father">Father&apos;s name</Label>
                    <Input
                      id="kyc-father"
                      value={form.father_name}
                      maxLength={255}
                      onChange={(event) => update("father_name", event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-phone">Phone</Label>
                    <Input
                      id="kyc-phone"
                      value={form.phone}
                      maxLength={32}
                      onChange={(event) => update("phone", event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-occupation">Occupation</Label>
                    <Input
                      id="kyc-occupation"
                      value={form.occupation}
                      maxLength={80}
                      onChange={(event) => update("occupation", event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3 sm:col-span-2">
                    <Label htmlFor="kyc-address1">Address line 1</Label>
                    <Input
                      id="kyc-address1"
                      value={form.address_line1}
                      maxLength={255}
                      onChange={(event) => update("address_line1", event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3 sm:col-span-2">
                    <Label htmlFor="kyc-address2">Address line 2 (optional)</Label>
                    <Input
                      id="kyc-address2"
                      value={form.address_line2}
                      maxLength={255}
                      onChange={(event) => update("address_line2", event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-city">City</Label>
                    <Input
                      id="kyc-city"
                      value={form.city}
                      maxLength={80}
                      onChange={(event) => update("city", event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-state">State</Label>
                    <Input
                      id="kyc-state"
                      value={form.state}
                      maxLength={80}
                      onChange={(event) => update("state", event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-pin">PIN code</Label>
                    <Input
                      id="kyc-pin"
                      value={form.postal_code}
                      maxLength={12}
                      onChange={(event) => update("postal_code", event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-country">Country</Label>
                    <Input
                      id="kyc-country"
                      value={form.country}
                      maxLength={80}
                      onChange={(event) => update("country", event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-income">Annual income</Label>
                    <Input
                      id="kyc-income"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.annual_income}
                      onChange={(event) => update("annual_income", event.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-source">Source of funds</Label>
                    <Select
                      id="kyc-source"
                      value={form.source_of_funds}
                      onChange={(event) =>
                        update("source_of_funds", event.target.value as KycSourceOfFunds)
                      }
                    >
                      {SOURCES.map((source) => (
                        <option key={source} value={source}>
                          {humanize(source)}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-pan">PAN</Label>
                    <Input
                      id="kyc-pan"
                      value={form.pan_number}
                      maxLength={10}
                      placeholder="ABCDE1234F"
                      onChange={(event) => update("pan_number", event.target.value.toUpperCase())}
                    />
                  </div>
                  <div className="flex flex-col gap-space-3">
                    <Label htmlFor="kyc-aadhaar">Aadhaar number</Label>
                    <Input
                      id="kyc-aadhaar"
                      value={form.aadhaar_number}
                      maxLength={12}
                      placeholder="12 digits"
                      onChange={(event) => update("aadhaar_number", event.target.value)}
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button onClick={saveStepOne} loading={savingDetails}>
                    Save and continue
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {step === 2 ? (
            <Card>
              <CardHeader>
                <CardTitle>Step 2 · Upload your documents</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-space-7">
                <p className="text-sm text-ink-tertiary">
                  Required documents are Aadhaar card, PAN card and residential certificate. Choose
                  a PDF or image file for each one (up to 5 MB).
                </p>

                {[...REQUIRED_DOCUMENTS, ...OPTIONAL_DOCUMENTS].map((type) => {
                  const existing = documents.find((item) => item.document_type === type);
                  const isRequired = REQUIRED_DOCUMENTS.includes(type);
                  return (
                    <div
                      key={type}
                      className="flex flex-col gap-space-5 rounded-md border border-border p-space-6"
                    >
                      <div className="flex flex-wrap items-center gap-space-4">
                        <span className="text-sm font-semibold text-ink-secondary">
                          {documentLabel(type)}
                        </span>
                        {isRequired ? (
                          <span className="text-xs text-destructive">Required</span>
                        ) : (
                          <span className="text-xs text-ink-tertiary">Optional</span>
                        )}
                        {existing ? <StatusBadge value={existing.verification_status} /> : null}
                      </div>

                      <div className="flex flex-col gap-space-3">
                        <Label htmlFor={`kyc-file-${type}`}>Choose file</Label>
                        <input
                          id={`kyc-file-${type}`}
                          type="file"
                          accept={ACCEPTED_FILES}
                          disabled={uploading !== null}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (file) void uploadFile(type, file);
                          }}
                          className="text-xs text-ink-tertiary file:mr-space-5 file:rounded-sm file:border file:border-border file:bg-surface-muted file:px-space-6 file:py-space-4 file:text-xs file:text-ink-secondary"
                        />
                      </div>

                      {existing ? (
                        <div className="flex flex-wrap items-center justify-between gap-space-4">
                          <span className="truncate text-xs text-ink-tertiary">
                            {existing.file_name} · {formatDateTime(existing.created_at)}
                          </span>
                          <div className="flex items-center gap-space-4">
                            <Button size="sm" variant="outline" onClick={() => viewDocument(existing)}>
                              <Eye aria-hidden="true" className="size-3.5" />
                              View
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => removeDocument(existing)}>
                              <Trash2 aria-hidden="true" className="size-3.5" />
                              Remove
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <span className="flex items-center gap-space-3 text-xs text-ink-tertiary">
                          <FileUp aria-hidden="true" className="size-3.5" />
                          {uploading === type ? "Uploading…" : "No file uploaded yet."}
                        </span>
                      )}
                    </div>
                  );
                })}

                <div className="flex flex-wrap justify-between gap-space-5">
                  <Button variant="outline" onClick={() => setStep(1)}>
                    Back
                  </Button>
                  <Button
                    onClick={() => {
                      setError(null);
                      setStep(3);
                    }}
                    disabled={missingRequired.length > 0}
                  >
                    Continue to agreement
                  </Button>
                </div>
                {missingRequired.length > 0 ? (
                  <p className="text-xs text-ink-tertiary">
                    Upload all required documents to continue:{" "}
                    {missingRequired.map(documentLabel).join(", ")}.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {step === 3 ? (
            <Card>
              <CardHeader>
                <CardTitle>Step 3 · Agreement</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-space-7">
                <div className="max-h-96 overflow-y-auto rounded-md border border-border bg-surface-muted p-space-8">
                  <KycAgreement />
                </div>

                <label className="flex items-start gap-space-5 rounded-md border border-border p-space-6">
                  <input
                    type="checkbox"
                    checked={declarationChecked}
                    onChange={(event) => setDeclarationChecked(event.target.checked)}
                    className="mt-space-1 size-4 shrink-0 accent-brand-accent"
                  />
                  <span className="text-sm text-ink-secondary">
                    I have read all clauses of this agreement. I accept them and I declare that my
                    details and documents are true.
                  </span>
                </label>

                <div className="flex flex-col gap-space-3 sm:max-w-sm">
                  <Label htmlFor="kyc-signature">Type your full name as your signature</Label>
                  <Input
                    id="kyc-signature"
                    value={signature}
                    maxLength={255}
                    onChange={(event) => setSignature(event.target.value)}
                  />
                </div>

                <div className="flex flex-wrap justify-between gap-space-5">
                  <Button variant="outline" onClick={() => setStep(2)} disabled={submitting}>
                    Back
                  </Button>
                  <Button
                    onClick={submitApplication}
                    loading={submitting}
                    disabled={!declarationChecked || signature.trim().length < 2}
                  >
                    <ShieldCheck aria-hidden="true" className="size-4" />
                    Accept and submit
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      <KycDocumentPreview
        document={previewDocument}
        title={previewDocument ? documentLabel(previewDocument.document_type) : "Document"}
        onClose={() => setPreviewDocument(null)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Staff / manager: review queue
// ---------------------------------------------------------------------------
function OfficerKyc() {
  const { user } = useAuth();
  const { toast } = useToast();
  const role = user?.role ?? "STAFF";
  // Staff give the first approval; a manager gives the last one.
  const canStaffApprove = role === "STAFF" || role === "ADMIN";
  const canFinalApprove = role === "MANAGER" || role === "ADMIN";
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<KycApplicationStatus | "">(
    role === "MANAGER" ? "STAFF_APPROVED" : "SUBMITTED",
  );
  const [reviewTarget, setReviewTarget] = useState<KycApplication | null>(null);
  const [rejectTarget, setRejectTarget] = useState<KycApplication | null>(null);
  const [previewDocument, setPreviewDocument] = useState<KycDocument | null>(null);

  const query = useQuery({
    queryKey: ["kyc-applications", statusFilter],
    queryFn: () =>
      kycApi.applications({
        page_size: 50,
        status: statusFilter === "" ? undefined : statusFilter,
      }),
    refetchInterval: 30_000,
  });

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["kyc-applications"] }),
      queryClient.invalidateQueries({ queryKey: ["kyc-application"] }),
      queryClient.invalidateQueries({ queryKey: ["kyc-documents"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    ]);
  }

  async function staffApprove(application: KycApplication) {
    try {
      await kycApi.decideApplication(application.id, "STAFF_APPROVED");
      toast({
        title: "Sent to the manager",
        description: "The form passed the staff check and waits for a manager.",
        variant: "success",
      });
      setReviewTarget(null);
      await invalidate();
    } catch (caught) {
      toast({
        title: "Staff approval failed",
        description: caught instanceof ApiError ? describeApiError(caught) : "Try again later.",
        variant: "error",
      });
    }
  }

  async function finalApprove(application: KycApplication) {
    try {
      await kycApi.decideApplication(application.id, "VERIFIED");
      toast({
        title: "KYC verified",
        description: "The customer's identity is now verified.",
        variant: "success",
      });
      setReviewTarget(null);
      await invalidate();
    } catch (caught) {
      toast({
        title: "Final approval failed",
        description: caught instanceof ApiError ? describeApiError(caught) : "Try again later.",
        variant: "error",
      });
    }
  }

  async function reject(reason: string) {
    if (!rejectTarget) return;
    await kycApi.decideApplication(rejectTarget.id, "REJECTED", reason);
    toast({
      title: "Application rejected",
      description: "The customer was notified and can correct and resubmit.",
      variant: "warning",
    });
    setRejectTarget(null);
    setReviewTarget(null);
    await invalidate();
  }

  async function viewDocument(document: KycDocument) {
    setPreviewDocument(document);
  }

  const rows = query.data?.items ?? [];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Identity"
        title="KYC review"
        description="Read every KYC form, its details and its uploaded documents. Staff check the form first. A manager then gives the last approval or rejects it with a reason."
        actions={
          <div className="flex flex-wrap items-center gap-space-4">
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as KycApplicationStatus | "")}
              className="h-8 w-40 text-xs"
            >
              <option value="SUBMITTED">Waiting for staff</option>
              <option value="STAFF_APPROVED">Waiting for manager</option>
              <option value="VERIFIED">Verified</option>
              <option value="REJECTED">Rejected</option>
              <option value="">All applications</option>
            </Select>
            <Button variant="outline" size="sm" onClick={() => query.refetch()} loading={query.isFetching}>
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh
            </Button>
          </div>
        }
      />

      {query.isError ? (
        <Alert variant="error" title="Applications unavailable">
          The KYC list could not be loaded.
        </Alert>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <caption className="sr-only">KYC applications</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Customer</TableHead>
                <TableHead>Submitted</TableHead>
                <TableHead>Documents</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Review</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((application) => (
                <TableRow key={application.id}>
                  <TableCell className="text-sm">
                    <div className="flex flex-col">
                      <span className="font-semibold text-ink-secondary">
                        {application.consumer?.full_name ?? application.full_name ?? "—"}
                      </span>
                      <span className="text-xs text-ink-tertiary">
                        {application.consumer?.email ?? ""}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">
                    {application.submitted_at ? formatDateTime(application.submitted_at) : "—"}
                  </TableCell>
                  <TableCell className="text-xs">{application.documents.length}</TableCell>
                  <TableCell>
                    <StatusBadge value={application.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setReviewTarget(application)}>
                      <FileCheck2 aria-hidden="true" className="size-3.5" />
                      Open
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-sm text-ink-tertiary">
                    {query.isLoading ? "Loading applications…" : "No KYC applications in this view."}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog
        open={Boolean(reviewTarget)}
        onOpenChange={(open) => {
          if (!open) setReviewTarget(null);
        }}
        title={reviewTarget ? `KYC form · ${reviewTarget.consumer?.full_name ?? "Customer"}` : "KYC form"}
        description={
          reviewTarget?.submitted_at
            ? `Submitted ${formatDateTime(reviewTarget.submitted_at)}`
            : undefined
        }
        size="lg"
        footer={
          reviewTarget &&
          (reviewTarget.status === "SUBMITTED" ||
            reviewTarget.status === "STAFF_APPROVED") ? (
            <>
              <Button variant="outline" onClick={() => setReviewTarget(null)}>
                Close
              </Button>
              <Button variant="outline" onClick={() => setRejectTarget(reviewTarget)}>
                <XCircle aria-hidden="true" className="size-4" />
                Reject
              </Button>
              {reviewTarget.status === "SUBMITTED" && canStaffApprove ? (
                <Button onClick={() => staffApprove(reviewTarget)}>
                  <CheckCircle2 aria-hidden="true" className="size-4" />
                  Staff approve
                </Button>
              ) : null}
              {reviewTarget.status === "STAFF_APPROVED" && canFinalApprove ? (
                <Button variant="success" onClick={() => finalApprove(reviewTarget)}>
                  <CheckCircle2 aria-hidden="true" className="size-4" />
                  Final approval
                </Button>
              ) : null}
            </>
          ) : (
            <Button variant="outline" onClick={() => setReviewTarget(null)}>
              Close
            </Button>
          )
        }
      >
        {reviewTarget ? (
          <div className="flex flex-col gap-space-8">
            <div className="flex items-center gap-space-4">
              <StatusBadge value={reviewTarget.status} />
              {reviewTarget.reviewed_by ? (
                <span className="text-xs text-ink-tertiary">
                  by {reviewTarget.reviewed_by.full_name}
                </span>
              ) : null}
            </div>

            {reviewTarget.status === "SUBMITTED" && !canStaffApprove ? (
              <Alert variant="warning" title="Waiting for staff approval">
                A member of staff must check this form and its documents first. A manager gives
                only the last approval.
              </Alert>
            ) : null}
            {reviewTarget.status === "STAFF_APPROVED" && !canFinalApprove ? (
              <Alert variant="warning" title="Waiting for the manager">
                Staff approved this form. A manager gives the last approval.
              </Alert>
            ) : null}

            <ApplicationSummary application={reviewTarget} />

            <div className="flex flex-col gap-space-5">
              <span className="text-sm font-semibold text-ink-secondary">Uploaded documents</span>
              {reviewTarget.documents.length === 0 ? (
                <p className="text-sm text-ink-tertiary">No documents uploaded.</p>
              ) : (
                reviewTarget.documents.map((document) => (
                  <DocumentRow
                    key={document.id}
                    document={document}
                    documentType={document.document_type}
                    onView={viewDocument}
                  />
                ))
              )}
            </div>

            <div className="rounded-md border border-border bg-surface-muted p-space-6">
              <p className="text-xs uppercase tracking-wide text-ink-tertiary">Declaration</p>
              <p className="mt-space-3 text-sm text-ink-secondary">
                {reviewTarget.declaration_accepted
                  ? `Accepted by ${reviewTarget.declaration_name ?? "customer"}${
                      reviewTarget.declaration_accepted_at
                        ? ` on ${formatDateTime(reviewTarget.declaration_accepted_at)}`
                        : ""
                    }.`
                  : "Not accepted."}
              </p>
            </div>

            {reviewTarget.review_note ? (
              <Alert variant="warning" title="Reviewer note">
                {reviewTarget.review_note}
              </Alert>
            ) : null}
          </div>
        ) : null}
      </Dialog>

      <KycDocumentPreview
        document={previewDocument}
        title={previewDocument ? documentLabel(previewDocument.document_type) : "Document"}
        onClose={() => setPreviewDocument(null)}
      />

      <ReasonDialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null);
        }}
        title="Reject this KYC application"
        description="The customer is notified and can correct the form and submit again."
        confirmLabel="Reject application"
        placeholder="Explain what is wrong with the details or documents…"
        tone="danger"
        onSubmit={reject}
      />
    </div>
  );
}

export default function KycPage() {
  const { user } = useAuth();
  if (user?.role === "CONSUMER") return <ConsumerKyc />;
  return <OfficerKyc />;
}

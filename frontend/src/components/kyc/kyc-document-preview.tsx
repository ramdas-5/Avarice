import { useEffect, useState } from "react";
import { Download } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ApiError, describeApiError, kycApi } from "@/lib/api";
import type { KycDocument } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

interface KycDocumentPreviewProps {
  document: KycDocument | null;
  title: string;
  onClose: () => void;
}

/**
 * Pop-up that shows an uploaded KYC file (PDF or image) without a download,
 * with a download button as an option.
 */
export function KycDocumentPreview({ document, title, onClose }: KycDocumentPreviewProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const documentId = document?.id ?? null;
  const contentType = document?.content_type ?? "";
  const fileName = document?.file_name ?? null;

  useEffect(() => {
    if (!documentId) {
      setUrl(null);
      setLoading(false);
      setError(null);
      return;
    }

    let objectUrl: string | null = null;
    let cancelled = false;
    setUrl(null);
    setError(null);
    setLoading(true);

    kycApi
      .documentFile(documentId)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((caught) => {
        if (cancelled) return;
        setError(
          caught instanceof ApiError ? describeApiError(caught) : "The file could not be loaded.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [documentId]);

  function download() {
    if (!url) return;
    const link = window.document.createElement("a");
    link.href = url;
    link.download = fileName ?? "kyc-document";
    window.document.body.appendChild(link);
    link.click();
    link.remove();
  }

  const isPdf = contentType === "application/pdf";
  const isImage = contentType.startsWith("image/");

  return (
    <Dialog
      open={document !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={
        document
          ? `${fileName ?? "No file name"} · ${formatDateTime(document.created_at)}`
          : undefined
      }
      size="xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={download} disabled={!url}>
            <Download aria-hidden="true" className="size-4" />
            Download
          </Button>
        </>
      }
    >
      {loading ? (
        <p className="py-space-8 text-center text-sm text-ink-tertiary">Loading the file…</p>
      ) : error ? (
        <Alert variant="error" title="File unavailable">
          {error}
        </Alert>
      ) : url && isPdf ? (
        <iframe
          src={url}
          title={title}
          className="h-[65vh] w-full rounded-md border border-border bg-black/5"
        />
      ) : url && isImage ? (
        <img
          src={url}
          alt={title}
          className="mx-auto max-h-[65vh] w-auto max-w-full rounded-md border border-border object-contain"
        />
      ) : (
        <Alert variant="warning" title="Preview not available">
          This file type cannot be shown here. Use the download button to open it.
        </Alert>
      )}
    </Dialog>
  );
}

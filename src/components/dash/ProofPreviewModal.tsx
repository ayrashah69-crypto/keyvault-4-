import { useEffect } from "react";
import { X } from "lucide-react";
import { btnGhost, Rows } from "./ui";

export function ProofPreviewModal({
  open,
  loading,
  error,
  imageUrl,
  reference,
  onClose,
}: {
  open: boolean;
  loading: boolean;
  error: string | null;
  imageUrl: string | null;
  reference: string | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Payment proof preview"
      className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur"
      onClick={onClose}
    >
      <div className="glass w-full max-w-lg rounded-2xl p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">Payment proof</h3>
            {reference && (
              <p className="font-mono text-xs text-muted-foreground">Ref: {reference}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close proof preview"
            className={btnGhost}
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {loading ? (
          <Rows n={3} />
        ) : error ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        ) : imageUrl ? (
          <div className="overflow-hidden rounded-xl border bg-muted/30">
            <img
              src={imageUrl}
              alt={reference ? `Payment proof for ${reference}` : "Payment proof"}
              className="max-h-[70vh] w-full object-contain"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

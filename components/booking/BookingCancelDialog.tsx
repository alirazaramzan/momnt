"use client";

import React, { useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  Textarea,
} from "@/components/ui";
import {
  CANCELLATION_REASON_PRESETS,
  MAX_CANCELLATION_REASON_LENGTH,
  type CancellationReasonPreset,
} from "@/lib/validators/booking";

export interface BookingCancelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "cancel" | "reject";
  bookingLabel: string;
  loading?: boolean;
  error?: string;
  onConfirm: (reason: string | null) => void;
}

export function BookingCancelDialog({
  open,
  onOpenChange,
  mode,
  bookingLabel,
  loading = false,
  error,
  onConfirm,
}: BookingCancelDialogProps) {
  const [preset, setPreset] = useState<CancellationReasonPreset>(
    CANCELLATION_REASON_PRESETS[0]
  );
  const [details, setDetails] = useState<string>("");
  const [localError, setLocalError] = useState<string>("");

  const isCancel = mode === "cancel";
  const isOther = preset === "Other";

  const resetAndClose = () => {
    setPreset(CANCELLATION_REASON_PRESETS[0]);
    setDetails("");
    setLocalError("");
    onOpenChange(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError("");

    if (!isCancel) {
      const trimmed = details.trim();
      if (trimmed.length > MAX_CANCELLATION_REASON_LENGTH) {
        setLocalError(
          `Keep your note to ${MAX_CANCELLATION_REASON_LENGTH} characters or fewer.`
        );
        return;
      }
      onConfirm(trimmed || null);
      return;
    }

    const trimmedDetails = details.trim();
    if (isOther && trimmedDetails.length === 0) {
      setLocalError("Please describe your reason for cancelling.");
      return;
    }

    const composed = isOther
      ? trimmedDetails
      : trimmedDetails
      ? `${preset}: ${trimmedDetails}`
      : preset;

    if (composed.length > MAX_CANCELLATION_REASON_LENGTH) {
      setLocalError(
        `Cancellation reason must be ${MAX_CANCELLATION_REASON_LENGTH} characters or fewer.`
      );
      return;
    }

    onConfirm(composed);
  };

  const remainingChars =
    MAX_CANCELLATION_REASON_LENGTH -
    (isCancel && !isOther && details.trim().length > 0
      ? `${preset}: ${details.trim()}`.length
      : details.length);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) resetAndClose();
      }}
    >
      <DialogContent onClose={resetAndClose}>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>
              {isCancel ? "Cancel booking" : "Decline booking request"}
            </DialogTitle>
            <DialogDescription>
              {isCancel
                ? `Tell the other party why you are cancelling ${bookingLabel}. This reason is shared with them and recorded on the booking.`
                : `Decline ${bookingLabel}. You can optionally share a brief reason with the client.`}
            </DialogDescription>
          </DialogHeader>

          {(localError || error) && (
            <p
              role="alert"
              className="font-sans text-xs font-medium text-alert"
            >
              {localError || error}
            </p>
          )}

          {isCancel && (
            <div className="space-y-1.5">
              <Label htmlFor="cancel-reason-preset">Reason</Label>
              <Select
                id="cancel-reason-preset"
                value={preset}
                onChange={(e) => {
                  setPreset(e.target.value as CancellationReasonPreset);
                  if (localError) setLocalError("");
                }}
              >
                {CANCELLATION_REASON_PRESETS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label
              htmlFor="cancel-reason-details"
              optional={!isCancel || !isOther}
            >
              {isCancel
                ? isOther
                  ? "Describe your reason"
                  : "Additional details"
                : "Reason for declining"}
            </Label>
            <Textarea
              id="cancel-reason-details"
              value={details}
              maxLength={MAX_CANCELLATION_REASON_LENGTH}
              onChange={(e) => {
                setDetails(e.target.value);
                if (localError) setLocalError("");
              }}
              placeholder={
                isCancel
                  ? isOther
                    ? "Enter your reason for cancelling (required)..."
                    : "Optional note for the other party..."
                  : "Optional note, e.g. already travelling that week..."
              }
              className="min-h-[88px]"
            />
            <p className="font-sans text-[11px] text-slate tabular-nums text-right">
              {Math.max(0, remainingChars)} characters left
            </p>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={loading}
              onClick={resetAndClose}
            >
              Keep booking
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={loading}
            >
              {isCancel ? "Confirm cancellation" : "Decline request"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

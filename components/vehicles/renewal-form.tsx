"use client";

import { useState } from "react";
import { FilePlus2, X } from "lucide-react";
import { toast } from "sonner";
import type { Vehicle, VehicleDocumentKind } from "@/lib/types";
import { newId, nowIso, todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";
import { validateDate } from "@/lib/validation";
import { documentKinds, POLICY_NUMBER_MAX, withRenewal, type Renewal } from "@/lib/vehicles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/common/date-picker";
import { FormField, inputClass } from "@/components/common/form-field";
import { useReportBusy, useUnsavedChanges } from "@/components/common/form-overlay";
import { ATTACHMENT_ACCEPT } from "@/components/files/attachment-ref";
import { fileErrorMessage } from "@/components/files/file-errors";
import { useAttachFiles } from "@/components/files/use-attach-files";

export type RenewalUpdate = (current: Vehicle) => Vehicle;

type RenewalFormProps = {
  id: string;
  vehicle: Vehicle;
  renewal: Renewal["key"];
  onSave: (update: RenewalUpdate) => void;
};

const paperKinds: Record<Renewal["key"], VehicleDocumentKind> = { insurance: "insurance", puc: "puc", registration: "rc", service: "service" };

const dateLabels: Record<Renewal["key"], string> = {
  insurance: "New valid till",
  puc: "New valid till",
  registration: "New valid till",
  service: "Next service due",
};

export function RenewalForm({ id, vehicle, renewal, onSave }: RenewalFormProps) {
  const attach = useAttachFiles();
  const [date, setDate] = useState("");
  const [policyNumber, setPolicyNumber] = useState(vehicle.insurance.policyNumber);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  useUnsavedChanges({ date, policyNumber, file: file?.name ?? "" });
  useReportBusy(uploading ? "Uploading…" : null);
  const kind = paperKinds[renewal];

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploading) return;
    const issue = date ? validateDate(date, { label: "date", today: todayIso() }) : "Choose the new date";
    setError(issue);
    if (issue) {
      window.document.getElementById(`${id}-date`)?.focus();
      return;
    }
    let stored;
    if (file) {
      setUploading(true);
      try {
        [stored] = await attach([file], vehicle.id);
      } catch (cause) {
        toast.error(fileErrorMessage(cause));
        return;
      } finally {
        setUploading(false);
      }
    }
    const paper = stored && {
      id: newId("vd"),
      kind,
      title: documentKinds[kind].label,
      file: stored,
      addedOn: todayIso(),
      expiresOn: renewal === "service" ? undefined : date,
    };
    onSave((current) => {
      const next = withRenewal(current, renewal, date, policyNumber.trim().toUpperCase());
      return { ...next, documents: paper ? [paper, ...next.documents] : next.documents, updatedAt: nowIso() };
    });
  }

  return (
    <form id={id} onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormField id={`${id}-date`} label={dateLabels[renewal]} required error={error}>
        {(control) => (
          <DatePicker
            {...control}
            value={date}
            onValueChange={(next) => {
              setDate(next);
              setError(null);
            }}
          />
        )}
      </FormField>
      {renewal === "insurance" && (
        <FormField id={`${id}-policy`} label="Policy number" optional>
          {(control) => (
            <Input
              {...control}
              value={policyNumber}
              onChange={(event) => setPolicyNumber(event.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={POLICY_NUMBER_MAX}
              className={cn(inputClass, "font-mono tabular-nums")}
            />
          )}
        </FormField>
      )}
      <div className="flex items-center gap-2">
        <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg border border-dashed px-3 text-sm transition-colors duration-150 hover:bg-muted/50 has-focus-visible:ring-2 has-focus-visible:ring-ring">
          <input
            type="file"
            accept={ATTACHMENT_ACCEPT}
            aria-label="Attach the new paper"
            className="sr-only"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              event.target.value = "";
            }}
          />
          <FilePlus2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate">{file ? file.name : "Attach the new paper (optional)"}</span>
        </label>
        {file && (
          <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Remove ${file.name}`} onClick={() => setFile(null)}>
            <X aria-hidden />
          </Button>
        )}
      </div>
    </form>
  );
}

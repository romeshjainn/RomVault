"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { useIsDesktop } from "@/lib/use-media-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { ConfirmDeleteDialog } from "@/components/common/confirm-delete-dialog";

export const DISCARD_DESCRIPTION = "What you've entered here hasn't been saved yet.";

const TEXT_INPUTS = ["text", "email", "tel", "url", "password", "number"];

const UnsavedReporter = createContext<((message: string | null) => void) | null>(null);
const BusyReporter = createContext<((label: string | null) => void) | null>(null);

export function useChangedSinceMount(values: unknown) {
  const snapshot = JSON.stringify(values);
  const [initial] = useState(snapshot);
  return snapshot !== initial;
}

export function useUnsavedChanges(values: unknown, description?: string) {
  const dirty = useChangedSinceMount(values);
  useReportUnsaved(dirty, description);
  return dirty;
}

export function useReportUnsaved(dirty: boolean, description = DISCARD_DESCRIPTION) {
  const report = useContext(UnsavedReporter);
  useEffect(() => {
    report?.(dirty ? description : null);
  }, [report, dirty, description]);
  useEffect(() => () => report?.(null), [report]);
}

export function useReportBusy(label: string | null) {
  const report = useContext(BusyReporter);
  useEffect(() => {
    report?.(label);
  }, [report, label]);
  useEffect(() => () => report?.(null), [report]);
}

type FormOverlayProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  formId: string;
  submitLabel: string;
  cancelLabel?: string;
  dirty?: boolean;
  children: React.ReactNode;
};

export function FormOverlay({ open, onOpenChange, title, description, formId, submitLabel, cancelLabel = "Cancel", dirty = false, children }: FormOverlayProps) {
  const isDesktop = useIsDesktop();
  const [reported, setReported] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const discardMessage = reported ?? (dirty ? DISCARD_DESCRIPTION : null);
  const guarded = open && discardMessage !== null;

  useEffect(() => {
    if (!guarded) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [guarded]);

  function requestClose() {
    if (guarded) setConfirming(true);
    else onOpenChange(false);
  }

  function handleOpenChange(next: boolean) {
    if (next) onOpenChange(true);
    else requestClose();
  }

  function interceptDismiss(event: Event) {
    if (!guarded) return;
    event.preventDefault();
    setConfirming(true);
  }

  function blockClosedSubmit(event: React.FormEvent) {
    if (open) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function moveToNextField(event: React.KeyboardEvent<HTMLDivElement>) {
    const field = event.target;
    if (event.key !== "Enter" || event.defaultPrevented || event.nativeEvent.isComposing || !(field instanceof HTMLInputElement)) return;
    const form = field.closest("form");
    if (!form || form.id !== formId || !TEXT_INPUTS.includes(field.type)) return;
    const fields = [...form.querySelectorAll<HTMLElement>("input:not([type=hidden]), textarea")].filter(
      (item) => item instanceof HTMLTextAreaElement || (item instanceof HTMLInputElement && TEXT_INPUTS.includes(item.type))
    );
    const next = fields.slice(fields.indexOf(field) + 1).find((item) => !item.hasAttribute("disabled") && item.offsetParent !== null);
    if (!next) return;
    event.preventDefault();
    next.focus();
  }

  const body = (
    <UnsavedReporter.Provider value={setReported}>
      <BusyReporter.Provider value={setBusyLabel}>{children}</BusyReporter.Provider>
    </UnsavedReporter.Provider>
  );

  const submitContent = busyLabel ? (
    <>
      <LoaderCircle className="motion-safe:animate-spin" aria-hidden />
      {busyLabel}
    </>
  ) : (
    submitLabel
  );

  const confirm = (
    <ConfirmDeleteDialog
      open={confirming && open}
      onOpenChange={setConfirming}
      title="Discard unsaved changes?"
      description={discardMessage ?? DISCARD_DESCRIPTION}
      confirmLabel="Discard changes"
      cancelLabel="Keep editing"
      tone="default"
      onConfirm={() => {
        setConfirming(false);
        onOpenChange(false);
      }}
    />
  );

  if (isDesktop) {
    return (
      <>
        <Dialog open={open} onOpenChange={handleOpenChange}>
          <DialogContent className="flex max-h-[min(46rem,calc(100dvh-4rem))] flex-col gap-0 p-0 sm:max-w-lg">
            <DialogHeader className="gap-1 border-b px-5 pt-5 pb-4">
              <DialogTitle className="text-base font-semibold tracking-tight">{title}</DialogTitle>
              {description && <DialogDescription>{description}</DialogDescription>}
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-5" onSubmitCapture={blockClosedSubmit}>{body}</div>
            <DialogFooter className="m-0 rounded-b-xl border-t bg-subtle px-5 py-3">
              <Button variant="ghost" onClick={requestClose}>
                {cancelLabel}
              </Button>
              <Button type="submit" form={formId} disabled={!open || busyLabel !== null}>
                {submitContent}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {confirm}
      </>
    );
  }

  return (
    <>
      <Drawer open={open} onOpenChange={handleOpenChange} dismissible={!guarded} repositionInputs={false}>
        <DrawerContent className="max-h-[92dvh]!" onEscapeKeyDown={interceptDismiss} onPointerDownOutside={interceptDismiss}>
          <DrawerHeader className="text-left">
            <DrawerTitle className="text-base font-semibold tracking-tight">{title}</DrawerTitle>
            {description && <DrawerDescription>{description}</DrawerDescription>}
          </DrawerHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4" onSubmitCapture={blockClosedSubmit} onKeyDown={moveToNextField}>{body}</div>
          <DrawerFooter className="flex-row border-t pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button variant="outline" className="h-11 flex-1" onClick={requestClose}>
              {cancelLabel}
            </Button>
            <Button type="submit" form={formId} disabled={!open || busyLabel !== null} className="h-11 flex-1">
              {submitContent}
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
      {confirm}
    </>
  );
}

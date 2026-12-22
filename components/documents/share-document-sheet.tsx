"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  Check,
  ChevronDown,
  CircleCheck,
  Copy,
  Download,
  Eye,
  Files,
  History,
  KeyRound,
  Link2,
  Loader2,
  Share2,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import type { Share, VaultDocument } from "@/lib/types";
import { getDocumentType } from "@/lib/document-types";
import { formatDateTime, formatFileSize, plural } from "@/lib/format";
import { useCopy } from "@/lib/use-copy";
import { useVault } from "@/lib/vault-store";
import { useVaultSession } from "@/lib/vault/session-provider";
import { createClient } from "@/lib/supabase/client";
import { createShareLink } from "@/lib/sharing/client";
import { SHARE_MAX_VIEWS, SHARE_PASSWORD_MAX_LENGTH } from "@/lib/sharing/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DetailOverlay } from "@/components/common/detail-overlay";
import { DetailAccordion, DetailAccordionSection } from "@/components/common/detail-accordion";
import { DatePicker } from "@/components/common/date-picker";
import { FormField, inputClass } from "@/components/common/form-field";
import { MaskedValue } from "@/components/common/masked-value";
import { SecretInput } from "@/components/common/secret-input";
import { StrengthMeter } from "@/components/passwords/strength-meter";
import { createShareAttachmentFetcher, shareErrorMessage } from "@/components/shared/share-attachments";
import {
  DAY_MS,
  EXPIRY_PRESETS,
  HOUR_MS,
  SHARE_RECIPIENT_MAX,
  defaultFileIds,
  documentCountIssue,
  firstInvalidField,
  isShareableFile,
  parseMaxViews,
  resolveExpiry,
  sanitizeViewLimit,
  validateShareForm,
  type ExpiryPresetId,
  type ShareFormErrors,
  type ShareFormField,
} from "@/components/shared/share-form";
import { displayShareUrl, toLocalIso, type ShareView } from "@/components/shared/share-sync";
import { useShareViews } from "@/components/shared/use-share-server";

type Progress =
  | { phase: "idle" }
  | { phase: "encrypting"; done: number; total: number }
  | { phase: "uploading"; done: number; total: number };

type Generated = {
  id: string;
  url: string;
  expiresAt: string;
  allowDownload: boolean;
  maxViews: number | null;
  hasPassword: boolean;
  password: string;
  fileCount: number;
  recipient: string;
};

type ShareDocumentSheetProps = {
  documents: VaultDocument[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (share: Share) => void;
  onRevoke: (share: Share) => void;
  initialFileIds?: string[];
};

const FIELD_IDS: Record<ShareFormField, string> = {
  files: "share-files",
  customDate: "share-expiry",
  recipient: "share-recipient",
  password: "share-password",
  maxViews: "share-max-views",
};

const currentTime = () => Date.now();

const dateInputValue = (ms: number) => toLocalIso(ms).slice(0, 10);

function progressLabel(progress: Progress) {
  if (progress.phase === "encrypting")
    return progress.total > 0 ? `Encrypting files ${Math.min(progress.done + 1, progress.total)} of ${progress.total}` : "Encrypting…";
  if (progress.phase === "uploading")
    return progress.done >= progress.total ? "Creating link…" : `Uploading ${progress.done + 1} of ${progress.total}`;
  return "";
}

function canNativeShare() {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

function LinkRow({ view, onRevoke }: { view: ShareView; onRevoke: () => void }) {
  const { copied, copy } = useCopy();
  const { link } = view.share;
  const canCopy = Boolean(link.url) && !view.meta.revokePending;

  return (
    <li className="flex items-center gap-1 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate font-mono text-sm">{link.url ? displayShareUrl(link.url) : "Link not saved on this vault"}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="font-mono tabular-nums">
            {view.meta.revokePending ? "Revoking…" : `Expires ${formatDateTime(link.expiresAt)}`}
          </span>
          {link.recipient && <span className="truncate">{link.recipient}</span>}
          <span className="flex items-center gap-1 tabular-nums">
            <Eye className="size-3" aria-hidden />
            {link.views}
            {view.meta.maxViews !== null && `/${view.meta.maxViews}`}
            <span className="sr-only">views</span>
          </span>
          {view.meta.hasPassword && <KeyRound className="size-3" aria-label="Password protected" />}
          {link.allowDownload && <Download className="size-3" aria-label="Download button on" />}
        </p>
      </div>
      {canCopy && (
        <Button
          variant="ghost"
          size="icon"
          className={cn("size-11 shrink-0 text-muted-foreground md:size-8", copied && "text-success")}
          aria-label="Copy link"
          onClick={() => copy(link.url, "share link")}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
      )}
      <Button
        variant="ghost"
        className="h-11 shrink-0 px-2.5 text-destructive hover:bg-destructive/10 hover:text-destructive md:h-8"
        onClick={onRevoke}
      >
        Revoke
      </Button>
    </li>
  );
}

function ShareResult({ generated, onAnother }: { generated: Generated; onAnother: () => void }) {
  const { copied, copy } = useCopy();
  const [nativeShare] = useState(canNativeShare);

  async function shareNatively() {
    try {
      await navigator.share({ title: "Shared documents", url: generated.url });
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      toast.error("Couldn't open the share menu", { description: "Copy the link instead." });
    }
  }

  const summary = [
    { label: "Expires", value: formatDateTime(generated.expiresAt), mono: true },
    { label: "Password", value: generated.hasPassword ? "Required" : "Not set" },
    { label: "View limit", value: generated.maxViews === null ? "No limit" : plural(generated.maxViews, "view"), mono: generated.maxViews !== null },
    { label: "Files", value: generated.fileCount === 0 ? "Details only" : plural(generated.fileCount, "file") },
    { label: "Downloads", value: generated.allowDownload ? "Download button on" : "Download button off" },
  ];

  return (
    <section aria-labelledby="share-result-title" className="space-y-4 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200">
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success">
          <CircleCheck className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 id="share-result-title" className="text-sm font-semibold">
            Link ready
          </h3>
          <p className="truncate text-xs text-muted-foreground">
            {generated.recipient ? `For ${generated.recipient}` : "Copy it and send it to the recipient."}
          </p>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border bg-subtle p-3">
        <p className="truncate font-mono text-sm" title={displayShareUrl(generated.url)}>
          {displayShareUrl(generated.url)}
        </p>
        <div className="flex gap-2">
          <Button className="h-11 flex-1 md:h-9" onClick={() => copy(generated.url, "share link")}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? "Copied" : "Copy link"}
          </Button>
          {nativeShare && (
            <Button variant="outline" className="h-11 bg-card md:h-9" onClick={shareNatively}>
              <Share2 aria-hidden />
              Share
            </Button>
          )}
        </div>
      </div>

      {generated.password && (
        <div className="rounded-xl border bg-card px-3.5 pt-3 pb-2">
          <p className="text-xs text-muted-foreground">Link password</p>
          <MaskedValue value={generated.password} label="link password" requireReveal mask={() => "••••••••"} className="-mr-1.5" />
          <p className="text-xs text-muted-foreground">Copy it now. It isn&apos;t shown again after you close this.</p>
          <Button
            variant="outline"
            className="mt-2 h-11 w-full bg-card md:h-9"
            onClick={() => copy(`${generated.url}\nPassword: ${generated.password}`, "link and password")}
          >
            <Copy aria-hidden />
            Copy link and password
          </Button>
        </div>
      )}

      <div role="note" className="flex gap-2.5 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        <div className="space-y-1">
          <p className="font-medium">The link includes the key that unlocks these documents.</p>
          <p className="text-xs text-muted-foreground">
            Anyone who has the full link can open it until it expires
            {generated.hasPassword ? " and they know the password" : ""}. Send it only to the person who needs it
            {generated.hasPassword ? ", and send the password in a separate message" : ""}.
          </p>
        </div>
      </div>

      <dl className="divide-y rounded-xl border bg-card px-3.5">
        {summary.map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-sm text-muted-foreground">{item.label}</dt>
            <dd className={cn("text-right text-sm", item.mono && "font-mono tabular-nums")}>{item.value}</dd>
          </div>
        ))}
      </dl>

      <Button variant="outline" className="h-11 w-full bg-card md:h-9" onClick={onAnother}>
        <Link2 aria-hidden />
        Create another link
      </Button>
    </section>
  );
}

const FORM_ID = "share-document-form";

export function ShareDocumentSheet({ documents, open, onOpenChange, onCreated, onRevoke, initialFileIds }: ShareDocumentSheetProps) {
  const { actions } = useVault();
  const session = useVaultSession();
  const { views, now, refresh } = useShareViews();
  const [preset, setPreset] = useState<ExpiryPresetId>("24h");
  const [customDate, setCustomDate] = useState("");
  const [recipient, setRecipient] = useState("");
  const [allowDownload, setAllowDownload] = useState(false);
  const [password, setPassword] = useState("");
  const [maxViews, setMaxViews] = useState("");
  const [protectionOpen, setProtectionOpen] = useState(false);
  const [fileIds, setFileIds] = useState<string[]>(() => initialFileIds ?? defaultFileIds(documents));
  const [submitted, setSubmitted] = useState(false);
  const [progress, setProgress] = useState<Progress>({ phase: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<Generated | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  if (documents.length === 0) return null;

  const [first] = documents;
  const multiple = documents.length > 1;
  const config = getDocumentType(first.type);
  const Icon = multiple ? Files : config.icon;
  const allFiles = documents.flatMap((doc) => doc.files);
  const unavailable = allFiles.filter((file) => !isShareableFile(file)).length;
  const selectedIds = fileIds.filter((id) => allFiles.some((file) => file.id === id && isShareableFile(file)));
  const fileCount = selectedIds.length;
  const ids = documents.map((doc) => doc.id);
  const activeLinks = views.filter((view) => view.share.status === "active" && ids.every((id) => view.share.documentIds.includes(id)));
  const activePreset = EXPIRY_PRESETS.find((item) => item.value === preset) ?? EXPIRY_PRESETS[1];
  const busy = progress.phase !== "idle";

  const values = { preset, customDate, recipient, password, maxViews, fileIds: selectedIds };
  const allErrors = validateShareForm(values, now);
  const errors: ShareFormErrors = {
    ...(submitted || customDate !== "" ? { customDate: allErrors.customDate } : {}),
    recipient: allErrors.recipient,
    password: allErrors.password,
    maxViews: allErrors.maxViews,
    files: documentCountIssue(documents.length) ?? allErrors.files,
  };

  const protection = [password ? "Password" : null, parseMaxViews(maxViews) !== null ? plural(Number(maxViews), "view") : null]
    .filter(Boolean)
    .join(" · ");

  function toggleFile(id: string, checked: boolean) {
    setFileIds((current) => (checked ? [...new Set([...current, id])] : current.filter((item) => item !== id)));
  }

  function changeOpen(next: boolean) {
    if (busy) return;
    if (!next) setGenerated((current) => current && { ...current, password: "" });
    onOpenChange(next);
  }

  function resetForAnother() {
    setGenerated(null);
    setSubmitted(false);
    setError(null);
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !session.userId) return;
    setSubmitted(true);
    if (documentCountIssue(documents.length)) {
      formRef.current?.querySelector<HTMLElement>(`#${FIELD_IDS.files}`)?.focus();
      return;
    }
    const startedAt = currentTime();
    const issues = validateShareForm(values, startedAt);
    const invalid = firstInvalidField(issues);
    if (invalid) {
      flushSync(() => {
        if (invalid === "password" || invalid === "maxViews") setProtectionOpen(true);
        setError(null);
      });
      formRef.current?.querySelector<HTMLElement>(`#${FIELD_IDS[invalid]}`)?.focus();
      return;
    }
    const expiresAt = resolveExpiry(values, startedAt);
    if (!expiresAt) return;

    setError(null);
    setProgress({ phase: "encrypting", done: 0, total: fileCount });
    try {
      const userId = session.userId;
      const vaultKey = session.getVaultKey();
      const supabase = createClient();
      const limit = parseMaxViews(maxViews);
      const created = await createShareLink({
        supabase,
        userId,
        documents,
        fileIds: selectedIds,
        expiresAt,
        allowDownload,
        maxViews: limit,
        password: password || null,
        fetchAttachment: createShareAttachmentFetcher({
          supabase,
          userId,
          vaultKey,
          onFile: (done) => setProgress({ phase: "encrypting", done, total: fileCount }),
        }),
        onProgress: (done, total) => setProgress({ phase: "uploading", done, total }),
      });

      const createdAt = new Date(startedAt).toISOString();
      const label = recipient.trim();
      const share: Share = {
        id: created.id,
        link: {
          id: created.id,
          url: created.url,
          createdAt,
          expiresAt: created.expiresAt,
          allowDownload: created.allowDownload,
          views: 0,
          recipient: label || undefined,
        },
        documentIds: ids,
        fileIds: selectedIds,
        status: "active",
        activity: [{ id: `${created.id}-created`, linkId: created.id, action: "created", at: createdAt }],
      };
      actions.save("shares", share);
      setGenerated({
        id: created.id,
        url: created.url,
        expiresAt: created.expiresAt,
        allowDownload: created.allowDownload,
        maxViews: created.maxViews,
        hasPassword: Boolean(password),
        password,
        fileCount,
        recipient: label,
      });
      setPassword("");
      setSubmitted(false);
      onCreated?.(share);
      haptic("success");
      toast.success(multiple ? `Share link created for ${documents.length} documents` : "Share link created");
      void refresh();
    } catch (cause) {
      const message = shareErrorMessage(cause);
      setError(message);
      toast.error("Couldn't create link", { description: message });
    } finally {
      setProgress({ phase: "idle" });
    }
  }

  return (
    <DetailOverlay
      open={open}
      onOpenChange={changeOpen}
      title={multiple ? `Share ${documents.length} documents` : `Share ${first.title}`}
      description={multiple ? "One encrypted link for the selected documents." : "Create an encrypted link that expires."}
      header={
        <span className={cn("mb-2 flex size-10 items-center justify-center rounded-lg", multiple ? "bg-primary/10 text-primary" : config.accent)}>
          <Icon className="size-5" aria-hidden />
        </span>
      }
      footer={
        <div className="w-full space-y-2">
          {error && !generated && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <p className="sr-only" aria-live="polite">
            {busy ? progressLabel(progress) : ""}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => changeOpen(false)} disabled={busy} className="h-11 flex-1 bg-card md:h-9">
              {generated ? "Done" : "Close"}
            </Button>
            {!generated && (
              <Button type="submit" form={FORM_ID} disabled={busy} className="h-11 flex-1 md:h-9">
                {busy ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <Link2 aria-hidden />}
                {busy ? progressLabel(progress) : "Create link"}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        {generated ? (
          <ShareResult generated={generated} onAnother={resetForAnother} />
        ) : (
          <form ref={formRef} id={FORM_ID} noValidate onSubmit={create} className="space-y-6" aria-busy={busy || undefined}>
            <fieldset className="space-y-2.5" disabled={busy}>
              <legend className="text-sm font-semibold">What&apos;s included</legend>
              <ul id={FIELD_IDS.files} tabIndex={-1} className="divide-y rounded-xl border bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {documents.map((doc) => {
                  const docConfig = getDocumentType(doc.type);
                  const DocIcon = docConfig.icon;
                  return (
                    <li key={doc.id} className="px-3.5 py-2.5">
                      <div className="flex items-center gap-3">
                        <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-md", docConfig.accent)}>
                          <DocIcon className="size-4" aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm">{doc.title}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {doc.type === "custom" && doc.customTypeLabel ? doc.customTypeLabel : docConfig.label} · details
                            {doc.files.length === 0 ? " only" : ` and ${plural(doc.files.filter((file) => selectedIds.includes(file.id)).length, "file")}`}
                          </p>
                        </div>
                      </div>
                      {doc.files.length > 0 && (
                        <ul className="mt-1.5 space-y-0.5 pl-11" aria-label={`Files in ${doc.title}`}>
                          {doc.files.map((file) => {
                            const shareable = isShareableFile(file);
                            const inputId = `share-file-${file.id}`;
                            return (
                              <li key={file.id}>
                                <label
                                  htmlFor={inputId}
                                  className={cn(
                                    "flex min-h-11 items-center gap-2.5 rounded-md text-sm md:min-h-9",
                                    shareable ? "cursor-pointer" : "cursor-not-allowed text-muted-foreground"
                                  )}
                                >
                                  <input
                                    id={inputId}
                                    type="checkbox"
                                    className="size-4 shrink-0 accent-primary"
                                    checked={shareable && selectedIds.includes(file.id)}
                                    disabled={!shareable}
                                    onChange={(event) => toggleFile(file.id, event.target.checked)}
                                  />
                                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                    {shareable ? formatFileSize(file.sizeKb) : "Not uploaded yet"}
                                  </span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
              {errors.files && <p role="alert" className="text-xs text-destructive">{errors.files}</p>}
              {unavailable > 0 && (
                <p className="text-xs text-warning">
                  {plural(unavailable, "file")} {unavailable === 1 ? "hasn't" : "haven't"} finished uploading to your vault, so{" "}
                  {unavailable === 1 ? "it" : "they"} can&apos;t be included yet.
                </p>
              )}
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <History className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                The recipient gets a copy of these details as they are now. Edits you make later won&apos;t show up in this link.
                Nothing else from your vault is included.
              </p>
            </fieldset>

            <fieldset className="space-y-2.5" disabled={busy}>
              <legend className="text-sm font-semibold">Link expires after</legend>
              <ToggleGroup
                type="single"
                variant="outline"
                spacing={0}
                value={preset}
                onValueChange={(value) => value && setPreset(value as ExpiryPresetId)}
                disabled={busy}
                className="grid w-full grid-cols-5 max-md:hidden"
              >
                {EXPIRY_PRESETS.map((item) => (
                  <ToggleGroupItem
                    key={item.value}
                    value={item.value}
                    aria-label={item.label}
                    className="h-11 w-full font-mono text-xs tabular-nums data-[state=on]:bg-primary data-[state=on]:text-primary-foreground md:h-9"
                  >
                    {item.short}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <Select value={preset} onValueChange={(value) => setPreset(value as ExpiryPresetId)} disabled={busy}>
                <SelectTrigger aria-label="Link expires after" className="h-11! w-full bg-card md:hidden">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPIRY_PRESETS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {preset === "custom" ? (
                <FormField
                  id={FIELD_IDS.customDate}
                  label="Expires at the end of"
                  required
                  hint="Between 1 hour and 90 days from now."
                  error={errors.customDate}
                  className="pt-1 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200"
                >
                  {(control) => (
                    <DatePicker
                      {...control}
                      value={customDate}
                      min={dateInputValue(now)}
                      max={dateInputValue(now + 89 * DAY_MS)}
                      onValueChange={setCustomDate}
                    />
                  )}
                </FormField>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Stops working {formatDateTime(toLocalIso(now + activePreset.hours * HOUR_MS))}.
                </p>
              )}
            </fieldset>

            <fieldset className="space-y-5" disabled={busy}>
              <FormField
                id={FIELD_IDS.recipient}
                label="Who is this for?"
                optional
                hint="Only for your records. It isn't sent with the link."
                error={errors.recipient}
              >
                {(control) => (
                  <Input
                    {...control}
                    value={recipient}
                    onChange={(event) => setRecipient(event.target.value)}
                    placeholder="e.g. HR at Acme"
                    autoComplete="off"
                    autoCapitalize="words"
                    maxLength={SHARE_RECIPIENT_MAX + 20}
                    className={inputClass}
                  />
                )}
              </FormField>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="allow-download">Show download button</Label>
                  <p id="allow-download-hint" className="mt-1 text-xs text-muted-foreground">
                    {fileCount === 0 ? "No files are included, so there's nothing to download." : "Turning this off only hides the button. People can still save what they see."}
                  </p>
                </div>
                <Switch
                  id="allow-download"
                  checked={allowDownload}
                  onCheckedChange={setAllowDownload}
                  aria-describedby="allow-download-hint"
                />
              </div>

              <div className="rounded-xl border bg-card">
                <button
                  type="button"
                  aria-expanded={protectionOpen}
                  aria-controls="share-protection"
                  onClick={() => setProtectionOpen((current) => !current)}
                  className="flex min-h-12 w-full items-center gap-2.5 rounded-xl px-4 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <KeyRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="flex-1">Extra protection</span>
                  <span className="text-xs font-normal text-muted-foreground">{protection || "Off"}</span>
                  <ChevronDown
                    className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", protectionOpen && "rotate-180")}
                    aria-hidden
                  />
                </button>
                {protectionOpen && (
                  <div id="share-protection" className="space-y-4 border-t px-4 pt-3 pb-4">
                    <FormField
                      id={FIELD_IDS.password}
                      label="Password"
                      optional
                      hint="At least 8 characters. Send it separately from the link."
                      error={errors.password}
                    >
                      {(control) => (
                        <div className="space-y-2">
                          <SecretInput
                            {...control}
                            label="Password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            autoComplete="new-password"
                            maxLength={SHARE_PASSWORD_MAX_LENGTH}
                          />
                          {password && <StrengthMeter password={password} />}
                        </div>
                      )}
                    </FormField>
                    <FormField
                      id={FIELD_IDS.maxViews}
                      label="View limit"
                      optional
                      hint={`The link stops opening after this many views (1–${SHARE_MAX_VIEWS}).`}
                      error={errors.maxViews}
                    >
                      {(control) => (
                        <Input
                          {...control}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          autoComplete="off"
                          value={maxViews}
                          onChange={(event) => setMaxViews(sanitizeViewLimit(event.target.value))}
                          placeholder="No limit"
                          className={cn(inputClass, "font-mono tabular-nums")}
                        />
                      )}
                    </FormField>
                  </div>
                )}
              </div>
            </fieldset>
          </form>
        )}

        <DetailAccordion>
          <DetailAccordionSection value="links" title="Active links" icon={Link2} meta={activeLinks.length}>
            {activeLinks.length === 0 ? (
              <p className="py-1 text-sm text-muted-foreground">No active links. Links you create appear here.</p>
            ) : (
              <ul className="divide-y">
                {activeLinks.map((view) => (
                  <LinkRow key={view.share.id} view={view} onRevoke={() => onRevoke(view.share)} />
                ))}
              </ul>
            )}
          </DetailAccordionSection>
        </DetailAccordion>
      </div>
    </DetailOverlay>
  );
}

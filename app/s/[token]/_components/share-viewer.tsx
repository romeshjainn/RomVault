"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Eye } from "lucide-react";
import { toast } from "sonner";
import { formatDateTime } from "@/lib/format";
import { decryptShareBundle, type ShareBundle, type SharedFile } from "@/lib/sharing/bundle";
import { fetchShareFile, requestShareAccess } from "@/lib/sharing/recipient";
import { importShareKey, parseShareFragment } from "@/lib/sharing/token";
import { Badge } from "@/components/ui/badge";
import { SharePasswordForm } from "./share-password-form";
import { ShareStatusPanel, type ShareProblem } from "./share-status-panel";
import { ShareViewerSkeleton } from "./share-viewer-skeleton";
import { SharedDocumentCard } from "./shared-document-card";
import { SharedDocumentNav } from "./shared-document-nav";
import type { SharedFileState } from "./shared-files";

type Phase =
  | { kind: "loading" }
  | { kind: "password"; pending: boolean; error?: string }
  | { kind: "problem"; problem: ShareProblem }
  | { kind: "ready"; bundle: ShareBundle; allowDownload: boolean; expiresAt: string };

const FILE_CONCURRENCY = 3;

const DOWNLOAD_DENIED: Partial<Record<string, string>> = {
  download_not_allowed: "Downloads are turned off for this link",
  revoked: "This link is no longer active",
  expired: "This link is no longer active",
  rate_limited: "Too many requests. Wait a few minutes, then try again.",
  network_error: "You're offline. Check your connection, then try again.",
  wrong_password: "The password for this link has changed. Reload the page.",
  password_required: "The password for this link has changed. Reload the page.",
};

function minutesText(seconds?: number) {
  const minutes = Math.max(1, Math.ceil((seconds ?? 300) / 60));
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

export function ShareViewer({ token }: { token: string }) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [fileStates, setFileStates] = useState<Record<string, SharedFileState>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const keyRef = useRef<CryptoKey | null>(null);
  const passwordRef = useRef<string | undefined>(undefined);
  const urlsRef = useRef<string[]>([]);
  const startedRef = useRef(false);

  const releaseUrls = useCallback(() => {
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current = [];
  }, []);

  const loadFiles = useCallback(async (key: CryptoKey, bundle: ShareBundle, signed: { id: string; url: string }[]) => {
    const urls = new Map(signed.map((entry) => [entry.id, entry.url]));
    const files = bundle.documents.flatMap((doc) => doc.files);
    setFileStates(Object.fromEntries(files.map((file) => [file.id, { state: "loading" } as const])));

    const queue = [...files];
    const worker = async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const signedUrl = urls.get(file.id);
        let next: SharedFileState = { state: "error" };
        if (signedUrl) {
          try {
            const decrypted = await fetchShareFile(key, file, signedUrl);
            const objectUrl = URL.createObjectURL(decrypted.blob);
            urlsRef.current.push(objectUrl);
            next = { state: "ready", url: objectUrl, blob: decrypted.blob };
          } catch {
            next = { state: "error" };
          }
        }
        const id = file.id;
        setFileStates((current) => ({ ...current, [id]: next }));
      }
    };
    await Promise.all(Array.from({ length: Math.min(FILE_CONCURRENCY, files.length) }, worker));
  }, []);

  const open = useCallback(
    async (password?: string) => {
      const encoded = parseShareFragment(window.location.hash);
      if (!encoded) return setPhase({ kind: "problem", problem: "missing_key" });
      if (!keyRef.current) {
        try {
          keyRef.current = await importShareKey(encoded);
        } catch {
          return setPhase({ kind: "problem", problem: "missing_key" });
        }
      }
      const key = keyRef.current;
      const outcome = await requestShareAccess(token, { password });

      switch (outcome.status) {
        case "ok": {
          let bundle: ShareBundle;
          try {
            bundle = await decryptShareBundle(key, outcome.bundle);
          } catch {
            return setPhase({ kind: "problem", problem: "decrypt_failed" });
          }
          passwordRef.current = password;
          releaseUrls();
          setPhase({ kind: "ready", bundle, allowDownload: outcome.allowDownload, expiresAt: outcome.expiresAt });
          await loadFiles(key, bundle, outcome.files);
          return;
        }
        case "password_required":
          return setPhase({ kind: "password", pending: false });
        case "wrong_password":
          return setPhase({ kind: "password", pending: false, error: "That password isn't right. Check it and try again." });
        case "rate_limited":
          if (password !== undefined) {
            return setPhase({
              kind: "password",
              pending: false,
              error: `Too many attempts. Wait ${minutesText(outcome.retryAfter)}, then try again.`,
            });
          }
          return setPhase({ kind: "problem", problem: "rate_limited" });
        case "expired":
        case "revoked":
        case "exhausted":
        case "not_found":
        case "network_error":
          return setPhase({ kind: "problem", problem: outcome.status });
        default:
          return setPhase({ kind: "problem", problem: "unavailable" });
      }
    },
    [token, loadFiles, releaseUrls],
  );

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void open();
  }, [open]);

  useEffect(() => releaseUrls, [releaseUrls]);

  const retry = useCallback(() => {
    setPhase({ kind: "loading" });
    void open(passwordRef.current);
  }, [open]);

  const download = useCallback(
    async (file: SharedFile, url: string) => {
      setDownloadingId(file.id);
      const outcome = await requestShareAccess(token, { password: passwordRef.current, intent: "download" });
      setDownloadingId(null);
      if (outcome.status !== "downloaded") {
        const message = DOWNLOAD_DENIED[outcome.status] ?? "The download couldn't be started. Try again.";
        toast.error(message);
        if (outcome.status === "revoked" || outcome.status === "expired") {
          releaseUrls();
          setPhase({ kind: "problem", problem: outcome.status });
        }
        return;
      }
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.name;
      anchor.rel = "noopener";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      toast.success(`Downloading ${file.name}`);
    },
    [token, releaseUrls],
  );

  if (phase.kind === "loading") return <ShareViewerSkeleton />;
  if (phase.kind === "problem") return <ShareStatusPanel problem={phase.problem} onRetry={retry} />;
  if (phase.kind === "password") {
    return (
      <SharePasswordForm
        pending={phase.pending}
        error={phase.error}
        onSubmit={(password) => {
          setPhase({ kind: "password", pending: true });
          void open(password);
        }}
      />
    );
  }

  const { bundle, allowDownload, expiresAt } = phase;
  const [first] = bundle.documents;
  const multiple = bundle.documents.length > 1;

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
          {multiple ? `${bundle.documents.length} shared documents` : first.title || first.typeLabel}
        </h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
          <span className="font-mono text-xs tabular-nums">Shared {formatDateTime(bundle.createdAt)}</span>
          <span className="font-mono text-xs tabular-nums">Link expires {formatDateTime(expiresAt)}</span>
          <Badge variant="outline" className="gap-1">
            {allowDownload ? <Download aria-hidden /> : <Eye aria-hidden />}
            {allowDownload ? "Download button on" : "Download button off"}
          </Badge>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        This is a copy from when the link was created. The sender may have updated these documents since.
      </p>
      {multiple && <SharedDocumentNav documents={bundle.documents} />}
      {bundle.documents.map((doc) => (
        <SharedDocumentCard
          key={doc.id}
          document={doc}
          fileStates={fileStates}
          allowDownload={allowDownload}
          downloadingId={downloadingId}
          onDownload={download}
          onRetry={retry}
        />
      ))}
    </div>
  );
}

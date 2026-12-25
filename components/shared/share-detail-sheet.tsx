"use client";

import Link from "next/link";
import { Ban, Check, ChevronRight, Download, Eye, History, KeyRound, Link2, PencilLine, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { VaultDocument } from "@/lib/types";
import type { OwnerShareActivity } from "@/lib/sharing/client";
import { getDocumentType } from "@/lib/document-types";
import { formatDateTime, formatRelative, plural } from "@/lib/format";
import { hrefForItem } from "@/lib/relations";
import { shareHeading, shareRecipient } from "@/lib/shares";
import { Button } from "@/components/ui/button";
import { DetailOverlay } from "@/components/common/detail-overlay";
import { DetailAccordion, DetailAccordionSection } from "@/components/common/detail-accordion";
import { CopyLinkButton } from "@/components/shared/copy-link-button";
import { ExpiryMeter } from "@/components/shared/expiry-meter";
import { ShareStatusBadge } from "@/components/shared/share-status-badge";
import { displayShareUrl, isUrgentAt, remainingFractionAt, toLocalIso, type ShareView } from "@/components/shared/share-sync";

type ShareDetailSheetProps = {
  view: ShareView | null;
  documents: VaultDocument[];
  hrefs?: Record<string, string>;
  now: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRevoke: () => void;
};

const serverActivityMeta: Record<OwnerShareActivity["action"], { label: string; icon: typeof Eye }> = {
  viewed: { label: "Viewed", icon: Eye },
  downloaded: { label: "Downloaded files", icon: Download },
  denied_password: { label: "Wrong password entered", icon: KeyRound },
  denied_expired: { label: "Blocked (expired or view limit)", icon: ShieldAlert },
  denied_revoked: { label: "Blocked after revoke", icon: ShieldAlert },
};

type ActivityEntry = { id: string; label: string; icon: typeof Eye; at: string; detail: string };

function activityOf(view: ShareView): ActivityEntry[] {
  const { share, meta } = view;
  const revoked: ActivityEntry[] =
    share.status === "revoked" && share.endedAt
      ? [{ id: "revoked", label: "Link revoked", icon: Ban, at: share.endedAt, detail: "By you" }]
      : [];

  if (meta.serverActivity) {
    return [
      ...revoked,
      ...meta.serverActivity.map((item) => ({
        id: String(item.id),
        label: serverActivityMeta[item.action].label,
        icon: serverActivityMeta[item.action].icon,
        at: toLocalIso(item.at),
        detail: item.device ?? "Unknown device",
      })),
      { id: "created", label: "Link created", icon: Link2, at: share.link.createdAt, detail: "By you" },
    ];
  }

  return [
    ...revoked,
    ...share.activity.map((item) => ({
      id: item.id,
      label: item.action === "created" ? "Link created" : item.action === "viewed" ? "Viewed" : "Downloaded files",
      icon: item.action === "created" ? Link2 : item.action === "viewed" ? Eye : Download,
      at: item.at,
      detail: item.device ? [item.device, item.location].filter(Boolean).join(" · ") : "By you",
    })),
  ];
}

function editedAfter(doc: VaultDocument, sharedAt: string) {
  const updated = Date.parse(doc.updatedAt);
  const shared = Date.parse(sharedAt);
  return Number.isFinite(updated) && Number.isFinite(shared) && updated > shared + 1000;
}

export function ShareDetailSheet({ view, documents, hrefs, now, open, onOpenChange, onRevoke }: ShareDetailSheetProps) {
  if (!view) return null;

  const { share, meta } = view;
  const { link } = share;
  const { title, icon: Icon, accent } = shareHeading(documents);
  const active = share.status === "active";
  const urgent = isUrgentAt(view, now);
  const nowIso = toLocalIso(now);
  const activity = activityOf(view);

  return (
    <DetailOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={link.recipient ? `Shared with ${link.recipient}` : shareRecipient(link)}
      header={
        <div className="mb-2 flex items-center justify-between gap-3">
          <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", accent)}>
            <Icon className="size-5" aria-hidden />
          </span>
          <ShareStatusBadge view={view} now={now} />
        </div>
      }
      footer={
        active ? (
          <Button variant="destructive" className="h-11 flex-1 md:h-9" onClick={onRevoke}>
            <Ban aria-hidden />
            {meta.revokePending ? "Try revoking again" : "Revoke access"}
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-5">
        <div className="space-y-3 rounded-xl border bg-subtle p-3.5">
          {link.url ? (
            <div className="flex items-center gap-1">
              <span className={cn("min-w-0 flex-1 truncate font-mono text-sm", !active && "text-muted-foreground line-through")}>
                {displayShareUrl(link.url)}
              </span>
              {active && !meta.revokePending && <CopyLinkButton url={link.url} />}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              This link isn&apos;t saved in your vault, so it can&apos;t be copied. You can still revoke it.
            </p>
          )}
          {meta.revokePending ? (
            <p role="status" className="text-xs text-warning">
              You revoked this link, but the server hasn&apos;t confirmed it yet. Vault keeps retrying.
            </p>
          ) : active ? (
            <div>
              <ExpiryMeter fraction={remainingFractionAt(link, now)} urgent={urgent} />
              <div className="mt-1.5 flex justify-between gap-3 font-mono text-xs text-muted-foreground tabular-nums">
                <span>Created {formatDateTime(link.createdAt)}</span>
                <span className={cn(urgent && "text-warning")}>Ends {formatDateTime(link.expiresAt)}</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">This link no longer opens for anyone.</p>
          )}
        </div>

        <section aria-labelledby="share-docs">
          <h3 id="share-docs" className="text-sm font-semibold">
            Documents <span className="font-normal text-muted-foreground tabular-nums">{documents.length}</span>
          </h3>
          {documents.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              The documents in this link were deleted from your vault. {active ? "Revoke the link to remove its copy." : ""}
            </p>
          ) : (
            <ul className="mt-2 divide-y overflow-hidden rounded-xl border bg-card">
              {documents.map((doc) => {
                const config = getDocumentType(doc.type);
                const DocIcon = config.icon;
                const edited = editedAfter(doc, link.createdAt);
                const sharedFiles = share.fileIds ? doc.files.filter((file) => share.fileIds?.includes(file.id)).length : null;
                const typeLabel = (doc.type === "custom" && doc.customTypeLabel) || config.label;
                return (
                  <li key={doc.id}>
                    <Link
                      href={hrefs?.[doc.id] ?? hrefForItem({ collection: "documents", id: doc.id })}
                      onClick={() => onOpenChange(false)}
                      className="flex min-h-12 items-center gap-3 px-3.5 py-2.5 outline-none transition-colors duration-150 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    >
                      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-md", config.accent)}>
                        <DocIcon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{doc.title}</span>
                        <span className={cn("flex items-center gap-1 text-xs", edited ? "text-warning" : "text-muted-foreground")}>
                          {edited && <PencilLine className="size-3 shrink-0" aria-hidden />}
                          <span className="truncate">
                            {edited
                              ? "Edited after sharing · recipient sees the earlier version"
                              : sharedFiles === null
                                ? typeLabel
                                : `${typeLabel} · ${sharedFiles === 0 ? "details only" : `${plural(sharedFiles, "file")} shared`}`}
                          </span>
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <DetailAccordion defaultValue={["activity"]}>
          <DetailAccordionSection value="access" title="Access" icon={ShieldCheck} meta={link.allowDownload ? "Download button on" : "Download button off"}>
            <dl className="divide-y">
              {[
                { label: "Download button", allowed: link.allowDownload },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-sm text-muted-foreground">{item.label}</dt>
                  <dd className={cn("flex items-center gap-1.5 text-sm", !item.allowed && "text-muted-foreground")}>
                    {item.allowed ? <Check className="size-4 text-success" aria-hidden /> : <X className="size-4" aria-hidden />}
                    {item.allowed ? "Allowed" : "Not allowed"}
                  </dd>
                </div>
              ))}
              {meta.serverActivity && (
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-sm text-muted-foreground">Password</dt>
                  <dd className={cn("text-sm", !meta.hasPassword && "text-muted-foreground")}>
                    {meta.hasPassword ? "Required" : "Not set"}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-sm text-muted-foreground">Total views</dt>
                <dd className="font-mono text-sm tabular-nums">
                  {link.views}
                  {meta.maxViews !== null && <span className="text-muted-foreground"> / {meta.maxViews}</span>}
                </dd>
              </div>
            </dl>
          </DetailAccordionSection>
          <DetailAccordionSection value="activity" title="Activity" icon={History} meta={plural(activity.length, "event")}>
            <ol>
              {activity.map((item, index) => {
                const ItemIcon = item.icon;
                return (
                  <li key={item.id} className="relative flex gap-3 pb-4 last:pb-0">
                    {index < activity.length - 1 && <span aria-hidden className="absolute top-8 bottom-0 left-3.5 w-px bg-border" />}
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full border bg-card text-muted-foreground">
                      <ItemIcon className="size-3.5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="text-sm">{item.label}</p>
                        <p className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatRelative(item.at, nowIso)}</p>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{item.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </DetailAccordionSection>
        </DetailAccordion>

        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Recipients only see a copy of these documents from {formatDateTime(link.createdAt)}. Nothing else in your vault is shared.
        </p>
      </div>
    </DetailOverlay>
  );
}

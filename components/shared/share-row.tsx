"use client";

import { Download, KeyRound } from "lucide-react";
import { cn } from "@/lib/utils";
import type { VaultDocument } from "@/lib/types";
import { plural } from "@/lib/format";
import { shareHeading, shareRecipient } from "@/lib/shares";
import { CopyLinkButton } from "@/components/shared/copy-link-button";
import { ShareStatusBadge } from "@/components/shared/share-status-badge";
import type { ShareView } from "@/components/shared/share-sync";

type ShareRowProps = {
  view: ShareView;
  documents: VaultDocument[];
  now: number;
  onOpen: () => void;
};

export function ShareRow({ view, documents, now, onOpen }: ShareRowProps) {
  const { share } = view;
  const { title, icon: Icon, accent } = shareHeading(documents);
  const active = share.status === "active";

  return (
    <li className="relative">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`View share: ${title}`}
        className="absolute inset-0 outline-none transition-colors duration-150 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      />
      <div className="pointer-events-none relative flex items-center gap-3 px-4 py-3">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", accent, !active && "opacity-60")}>
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-sm font-medium", !active && "text-muted-foreground")}>{title}</p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <span className="truncate">{shareRecipient(share.link)}</span>
            <span className="shrink-0 tabular-nums">
              · {view.meta.maxViews === null ? plural(share.link.views, "view") : `${share.link.views} of ${view.meta.maxViews} views`}
            </span>
            {view.meta.hasPassword && <KeyRound className="size-3 shrink-0" role="img" aria-label="Password protected" />}
            {share.link.allowDownload && <Download className="size-3 shrink-0" role="img" aria-label="Download button on" />}
          </p>
          <ShareStatusBadge view={view} now={now} className="mt-1.5 sm:hidden" />
        </div>
        <ShareStatusBadge view={view} now={now} className="hidden shrink-0 sm:inline-flex" />
        {active && share.link.url && !view.meta.revokePending && (
          <span className="pointer-events-auto -mr-1.5">
            <CopyLinkButton url={share.link.url} label={`Copy link for ${title}`} />
          </span>
        )}
      </div>
    </li>
  );
}

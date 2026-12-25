"use client";

import type { SharedDocument } from "@/lib/sharing/bundle";
import { Button } from "@/components/ui/button";

export function SharedDocumentNav({ documents }: { documents: SharedDocument[] }) {
  return (
    <nav aria-label="Documents in this link" className="sticky top-0 z-20 -mx-1 bg-background px-1 py-2">
      <ul className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
        {documents.map((doc) => (
          <li key={doc.id} className="shrink-0">
            <Button
              type="button"
              variant="outline"
              className="h-11 max-w-56 rounded-full bg-card md:h-9"
              onClick={() => window.document.getElementById(`doc-${doc.id}`)?.closest("article")?.scrollIntoView?.({ block: "start" })}
            >
              <span className="truncate">{doc.title || doc.typeLabel}</span>
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

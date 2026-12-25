"use client";

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import type { VaultDocument } from "@/lib/types";
import { documentTypeLabel, getDocumentType, matchesDocumentQuery, sortDocuments } from "@/lib/document-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormOverlay } from "@/components/common/form-overlay";

type DocumentPickerProps = {
  documents: VaultDocument[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (ids: string[]) => void;
};

const FORM_ID = "share-document-picker";

export function DocumentPicker({ documents, open, onOpenChange, onPick }: DocumentPickerProps) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const matches = sortDocuments(documents, "name").filter((doc) => matchesDocumentQuery(doc, query));

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ids = picked.filter((id) => documents.some((doc) => doc.id === id));
    if (ids.length === 0) {
      setError(true);
      return;
    }
    onPick(ids);
  }

  return (
    <FormOverlay open={open} onOpenChange={onOpenChange} title="Choose documents" description="Pick what goes into the link." formId={FORM_ID} submitLabel="Continue">
      <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-3">
        {documents.length === 0 ? (
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>You don&apos;t have any documents yet.</p>
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/documents">Go to documents</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search documents"
                aria-label="Search documents to share"
                className="h-11 bg-card pl-9 text-base md:h-9 md:text-sm"
              />
            </div>
            {error && picked.length === 0 && (
              <p role="alert" className="text-xs text-destructive">
                Choose at least one document.
              </p>
            )}
            {matches.length === 0 ? (
              <p className="text-sm text-muted-foreground">No documents match.</p>
            ) : (
              <ul className="divide-y rounded-xl border bg-card">
                {matches.map((doc) => {
                  const config = getDocumentType(doc.type);
                  const Icon = config.icon;
                  return (
                    <li key={doc.id}>
                      <label className="flex min-h-14 cursor-pointer items-center gap-3 px-3.5 py-2">
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-primary"
                          checked={picked.includes(doc.id)}
                          onChange={(event) =>
                            setPicked((current) => (event.target.checked ? [...current, doc.id] : current.filter((id) => id !== doc.id)))
                          }
                        />
                        <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-md", config.accent)}>
                          <Icon className="size-4" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{doc.title}</span>
                          <span className="block truncate text-xs text-muted-foreground">{documentTypeLabel(doc)}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </form>
    </FormOverlay>
  );
}

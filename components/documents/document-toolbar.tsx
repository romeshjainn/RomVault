"use client";

import Link from "next/link";
import { ArrowDownUp, FileStack, Link2, ListChecks, ScanLine, Search, Tag, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DocumentTypeId } from "@/lib/types";
import { documentSortLabels, type DocumentSort } from "@/lib/document-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type DocumentFilter = DocumentTypeId | "all" | "favorites" | "expired" | "attention" | "incomplete";

export const ALL_TAGS = "__all";

type DocumentToolbarProps = {
  query: string;
  onQueryChange: (query: string) => void;
  total: number;
  sort: DocumentSort;
  onSortChange: (sort: DocumentSort) => void;
  tags: string[];
  tag: string;
  onTagChange: (tag: string) => void;
  onAdd: () => void;
  onScan: () => void;
  onImageToPdf: () => void;
  selecting: boolean;
  onSelectingChange: (selecting: boolean) => void;
};

const controlClass = "h-11! w-auto min-w-0 gap-1.5 bg-card text-sm md:h-9!";

export function DocumentToolbar({
  query,
  onQueryChange,
  total,
  sort,
  onSortChange,
  tags,
  tag,
  onTagChange,
  onAdd,
  onScan,
  onImageToPdf,
  selecting,
  onSelectingChange,
}: DocumentToolbarProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search by name, number, holder or tag"
            aria-label="Search documents"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            className="h-12 rounded-xl bg-card pr-11 pl-10.5 text-base shadow-card md:h-11 md:text-sm [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onQueryChange("")}
              aria-label="Clear search"
              className="absolute top-1/2 right-0.5 size-11 -translate-y-1/2 text-muted-foreground md:size-9"
            >
              <X aria-hidden />
            </Button>
          )}
        </div>

        <Button onClick={onAdd} className="h-11 px-4 max-md:hidden" aria-label="Upload document">
          <Upload aria-hidden />
          Upload
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none]">
          {total > 0 && (
            <>
              {total > 1 && (
                <Select value={sort} onValueChange={(value) => onSortChange(value as DocumentSort)}>
                  <SelectTrigger aria-label={`Sort by ${documentSortLabels[sort].toLowerCase()}`} size="sm" className={controlClass}>
                    <ArrowDownUp className="text-muted-foreground" aria-hidden />
                    <span className="max-sm:sr-only">
                      <SelectValue />
                    </span>
                  </SelectTrigger>
                  <SelectContent align="start">
                    {(Object.keys(documentSortLabels) as DocumentSort[]).map((key) => (
                      <SelectItem key={key} value={key}>
                        {documentSortLabels[key]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {tags.length > 0 && (
                <Select value={tag} onValueChange={onTagChange}>
                  <SelectTrigger
                    aria-label={tag === ALL_TAGS ? "Filter by tag" : `Filtered by tag ${tag}`}
                    size="sm"
                    className={cn(controlClass, tag !== ALL_TAGS && "border-primary text-primary")}
                  >
                    <Tag className={tag !== ALL_TAGS ? "text-primary" : "text-muted-foreground"} aria-hidden />
                    <span className="max-sm:sr-only">
                      <SelectValue />
                    </span>
                  </SelectTrigger>
                  <SelectContent align="start">
                    <SelectItem value={ALL_TAGS}>All tags</SelectItem>
                    {tags.map((item) => (
                      <SelectItem key={item} value={item}>
                        #{item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </>
          )}
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" aria-label="Scan or make a PDF" className="h-11 shrink-0 bg-card px-3 md:hidden">
              <ScanLine aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onScan} className="min-h-11">
              <ScanLine aria-hidden />
              Scan document
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onImageToPdf} className="min-h-11">
              <FileStack aria-hidden />
              Image to PDF
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="min-h-11">
              <Link href="/shared">
                <Link2 aria-hidden />
                Shared links
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="outline" onClick={onScan} aria-label="Scan document" className="h-11 shrink-0 bg-card px-3 max-md:hidden md:h-9">
          <ScanLine aria-hidden />
          <span className="max-sm:sr-only">Scan</span>
        </Button>
        <Button variant="outline" onClick={onImageToPdf} aria-label="Image to PDF" className="h-11 shrink-0 bg-card px-3 max-md:hidden md:h-9">
          <FileStack aria-hidden />
          <span className="max-sm:sr-only">Image to PDF</span>
        </Button>
        <Button variant="outline" asChild className="h-11 shrink-0 bg-card px-3 max-md:hidden md:h-9">
          <Link href="/shared" aria-label="Shared links">
            <Link2 aria-hidden />
            <span className="max-sm:sr-only">Shared links</span>
          </Link>
        </Button>
        {total > 0 && (
          <Button
            variant="outline"
            onClick={() => onSelectingChange(!selecting)}
            aria-pressed={selecting}
            aria-label={selecting ? "Done selecting" : "Select documents"}
            className={cn("h-11 shrink-0 bg-card px-3 md:h-9", selecting && "border-primary text-primary hover:text-primary")}
          >
            <ListChecks aria-hidden />
            <span className="max-sm:sr-only">{selecting ? "Done" : "Select"}</span>
          </Button>
        )}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useEffectEvent } from "react";
import { noteFiltersHash, readNoteFilters, type NoteUrlFilters } from "@/components/notes/note-filters-url";

export function useNoteFiltersUrl(filters: NoteUrlFilters, apply: (filters: NoteUrlFilters) => void) {
  const hash = noteFiltersHash(filters);

  const restore = useEffectEvent(() => {
    const saved = readNoteFilters(window.location.hash);
    if (saved) apply(saved);
  });

  useEffect(() => {
    const onHashChange = () => restore();
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    const { pathname, search, hash: current } = window.location;
    if (pathname !== "/notes" || current === hash) return;
    window.history.replaceState(null, "", `${pathname}${search}${hash}`);
  }, [hash]);

  return hash;
}

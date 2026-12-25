import { noteTypeIds, noteViewIds, type NoteTypeFilter, type NoteView } from "@/lib/notes";

export type NoteUrlFilters = { view: NoteView; type: NoteTypeFilter; tag: string | null; category: string | null };

export function readNoteFilters(hash: string): NoteUrlFilters | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (!["view", "type", "tag", "category"].some((key) => params.has(key))) return null;
  return {
    view: noteViewIds.find((id) => id === params.get("view")) ?? "all",
    type: noteTypeIds.find((id) => id === params.get("type")) ?? "all",
    tag: params.get("tag") || null,
    category: params.get("category") || null,
  };
}

export function noteFiltersHash({ view, type, tag, category }: NoteUrlFilters) {
  const params = new URLSearchParams();
  if (view !== "all") params.set("view", view);
  if (type !== "all") params.set("type", type);
  if (tag) params.set("tag", tag);
  if (category) params.set("category", category);
  const value = params.toString();
  return value ? `#${value}` : "";
}

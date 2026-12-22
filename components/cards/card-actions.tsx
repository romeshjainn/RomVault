import { ClipboardCopy, Share2, Trash2 } from "lucide-react";
import { cardDetailsText, type CardFace } from "@/lib/cards";
import { copyText } from "@/lib/use-copy";
import type { ItemAction } from "@/components/finance/item-actions-menu";

export function cardMenuActions(face: CardFace, name: string, onDelete: () => void): ItemAction[] {
  const text = cardDetailsText(face, name);

  async function share() {
    if (navigator.share) {
      await navigator.share({ title: name, text }).catch(() => undefined);
      return;
    }
    await copyText(text, "Card summary");
  }

  return [
    { id: "copy", label: "Copy summary", icon: ClipboardCopy, onSelect: () => copyText(text, "Card summary") },
    { id: "share", label: "Share summary", icon: Share2, onSelect: share },
    { id: "delete", label: "Delete card", icon: Trash2, onSelect: onDelete, destructive: true },
  ];
}

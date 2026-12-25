"use client";

import { BadgeCheck, Copy, Ellipsis, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type ContactRowMenuProps = {
  name: string;
  onCopy: () => void;
  onMakePrimary?: () => void;
  onEdit: () => void;
  onDelete?: () => void;
};

export function ContactRowMenu({ name, onCopy, onMakePrimary, onEdit, onDelete }: ContactRowMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground hover:text-foreground md:size-8" aria-label={`More actions for ${name}`}>
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onSelect={onCopy}>
          <Copy aria-hidden />
          Copy
        </DropdownMenuItem>
        {onMakePrimary && (
          <DropdownMenuItem onSelect={onMakePrimary}>
            <BadgeCheck aria-hidden />
            Make primary
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil aria-hidden />
          Edit
        </DropdownMenuItem>
        {onDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 aria-hidden />
              Delete
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

"use client";

import { Ellipsis, ExternalLink, Eye, Pencil, Pin, PinOff, Trash2, User } from "lucide-react";
import type { Credential } from "@/lib/types";
import { safeHref } from "@/lib/credentials";
import { useCopy } from "@/lib/use-copy";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type CredentialRowMenuProps = {
  credential: Credential;
  onView: () => void;
  onEdit: () => void;
  onTogglePin: () => void;
  onOpenSite: () => void;
  onDelete: () => void;
};

export function CredentialRowMenu({ credential, onView, onEdit, onTogglePin, onOpenSite, onDelete }: CredentialRowMenuProps) {
  const href = safeHref(credential.url);
  const { copy } = useCopy();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`More actions for ${credential.name}`}
          className="size-11 text-muted-foreground hover:text-foreground md:size-8"
        >
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onSelect={onView}>
          <Eye aria-hidden />
          View details
        </DropdownMenuItem>
        {credential.username && (
          <DropdownMenuItem onSelect={() => void copy(credential.username, "username")}>
            <User aria-hidden />
            Copy username
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil aria-hidden />
          Edit login
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onTogglePin}>
          {credential.favorite ? <PinOff aria-hidden /> : <Pin aria-hidden />}
          {credential.favorite ? "Unpin" : "Pin to top"}
        </DropdownMenuItem>
        {href && (
          <DropdownMenuItem asChild>
            <a href={href} target="_blank" rel="noopener noreferrer" onClick={onOpenSite}>
              <ExternalLink aria-hidden />
              Open website
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2 aria-hidden />
          Delete login
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

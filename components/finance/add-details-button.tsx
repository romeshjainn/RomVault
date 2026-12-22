import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

type AddDetailsButtonProps = { label: string; onClick: () => void };

export function AddDetailsButton({ label, onClick }: AddDetailsButtonProps) {
  return (
    <Button variant="ghost" className="-mx-2.5 mt-1 h-11 max-w-full justify-start px-2.5 text-muted-foreground hover:text-foreground md:h-9" onClick={onClick}>
      <Plus aria-hidden />
      <span className="truncate">{label}</span>
    </Button>
  );
}

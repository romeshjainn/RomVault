import { cn } from "@/lib/utils";
import { LinkedSegments } from "@/components/notes/linked-segments";

type LinkedTextProps = { text: string; className?: string };

export function LinkedText({ text, className }: LinkedTextProps) {
  return (
    <p className={cn("break-words whitespace-pre-line", className)}>
      <LinkedSegments text={text} />
    </p>
  );
}

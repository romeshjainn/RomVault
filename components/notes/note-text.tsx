import { cn } from "@/lib/utils";
import { NoteInline } from "@/components/notes/note-inline";
import { parseNoteBlocks } from "@/components/notes/note-markup";

type NoteTextProps = { text: string; className?: string };

export function NoteText({ text, className }: NoteTextProps) {
  return (
    <div className={cn("space-y-2 break-words", className)}>
      {parseNoteBlocks(text).map((block, index) => {
        if (block.kind === "text")
          return (
            <p key={index} className="whitespace-pre-line">
              <NoteInline text={block.text} />
            </p>
          );
        const List = block.kind === "bullets" ? "ul" : "ol";
        return (
          <List key={index} className={cn("space-y-1 pl-6 marker:text-muted-foreground", block.kind === "bullets" ? "list-disc" : "list-decimal")}>
            {block.items.map((item, row) => (
              <li key={row} value={item.value}>
                <NoteInline text={item.text} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

import { LinkedSegments } from "@/components/notes/linked-segments";
import { splitBold } from "@/components/notes/note-markup";

export function NoteInline({ text }: { text: string }) {
  return splitBold(text).map((segment, index) =>
    segment.bold ? (
      <strong key={index} className="font-semibold">
        <LinkedSegments text={segment.text} />
      </strong>
    ) : (
      <LinkedSegments key={index} text={segment.text} />
    )
  );
}

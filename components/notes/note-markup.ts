export type NoteListItem = { value?: number; text: string };

export type NoteBlock =
  | { kind: "text"; text: string }
  | { kind: "bullets"; items: NoteListItem[] }
  | { kind: "numbers"; items: NoteListItem[] };

export type InlineSegment = { bold: boolean; text: string };

const BULLET = /^\s*[-*•]\s+(\S.*)$/;
const NUMBER = /^\s*(\d{1,3})[.)]\s+(\S.*)$/;
const BOLD = /\*\*(\S(?:.*?\S)?)\*\*/g;

export function parseNoteBlocks(content: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  for (const line of content.split(/\r?\n/)) {
    const bullet = BULLET.exec(line);
    const number = bullet ? null : NUMBER.exec(line);
    const last = blocks.at(-1);
    if (bullet) {
      if (last?.kind === "bullets") last.items.push({ text: bullet[1] });
      else blocks.push({ kind: "bullets", items: [{ text: bullet[1] }] });
    } else if (number) {
      const item = { value: Number(number[1]), text: number[2] };
      if (last?.kind === "numbers") last.items.push(item);
      else blocks.push({ kind: "numbers", items: [item] });
    } else if (last?.kind === "text") last.text += `\n${line}`;
    else blocks.push({ kind: "text", text: line });
  }
  return blocks
    .map((block) => (block.kind === "text" ? { ...block, text: block.text.replace(/^(?:[^\S\n]*\n)+|\s+$/g, "") } : block))
    .filter((block) => block.kind !== "text" || block.text.trim().length > 0);
}

export function splitBold(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(BOLD)) {
    if (match.index > last) segments.push({ bold: false, text: text.slice(last, match.index) });
    segments.push({ bold: true, text: match[1] });
    last = match.index + match[0].length;
  }
  if (last < text.length) segments.push({ bold: false, text: text.slice(last) });
  return segments;
}

export function plainNoteText(content: string) {
  return content.replace(BOLD, "$1");
}

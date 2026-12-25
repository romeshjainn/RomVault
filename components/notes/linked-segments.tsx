import { linkify } from "@/lib/notes";

export function LinkedSegments({ text }: { text: string }) {
  return linkify(text).map((segment, index) =>
    segment.kind === "link" ? (
      <a
        key={index}
        href={segment.href}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-sm text-primary underline decoration-primary/30 underline-offset-2 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring"
      >
        {segment.value}
      </a>
    ) : (
      segment.value
    )
  );
}

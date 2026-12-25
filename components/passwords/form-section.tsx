import { SectionHeading } from "@/components/common/section-heading";

type FormSectionProps = { id: string; title: string; children: React.ReactNode };

export function FormSection({ id, title, children }: FormSectionProps) {
  return (
    <section aria-labelledby={id} className="space-y-4">
      <SectionHeading level={3} id={id} className="text-xs font-medium text-muted-foreground">
        {title}
      </SectionHeading>
      {children}
    </section>
  );
}

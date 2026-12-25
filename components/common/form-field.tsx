import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";

export const inputClass = "h-11 text-base md:h-9 md:text-sm";
export const triggerClass = "h-11! w-full text-base md:h-9! md:text-sm";

export type FieldControlProps = {
  id: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
  "aria-required"?: true;
};

export function fieldControlProps(
  id: string,
  { error, hint, required, describedBy }: { error?: string | null; hint?: string; required?: boolean; describedBy?: string } = {}
): FieldControlProps {
  const message = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const ids = [message, describedBy].filter(Boolean).join(" ");
  return {
    id,
    ...(error ? { "aria-invalid": true as const } : {}),
    ...(ids ? { "aria-describedby": ids } : {}),
    ...(required ? { "aria-required": true as const } : {}),
  };
}

export function FieldLabel({ optional, className, children, ...props }: React.ComponentProps<typeof Label> & { optional?: boolean }) {
  return (
    <Label className={cn("text-sm font-medium text-foreground md:text-xs md:text-muted-foreground", className)} {...props}>
      {children}
      {optional && <span className="font-normal text-muted-foreground"> · optional</span>}
    </Label>
  );
}

export function FieldMessage({ id, hint, error }: { id: string; hint?: string; error?: string | null }) {
  if (error)
    return (
      <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
        {error}
      </p>
    );
  return hint ? (
    <p id={`${id}-hint`} className="text-xs text-muted-foreground">
      {hint}
    </p>
  ) : null;
}

type FormFieldProps = {
  group?: boolean;
  id: string;
  label: string;
  optional?: boolean;
  required?: boolean;
  hint?: string;
  error?: string | null;
  describedBy?: string;
  className?: string;
  children: React.ReactNode | ((control: FieldControlProps) => React.ReactNode);
};

export function FormField({ id, label, optional, required, hint, error, describedBy, group, className, children }: FormFieldProps) {
  const control = fieldControlProps(id, { error, hint, required, describedBy });
  return (
    <div
      className={cn("space-y-1.5", className)}
      {...(group ? { role: "group", "aria-labelledby": `${id}-label`, "aria-describedby": control["aria-describedby"] } : {})}
    >
      <FieldLabel id={group ? `${id}-label` : undefined} htmlFor={group ? undefined : id} optional={optional}>
        {label}
      </FieldLabel>
      {typeof children === "function" ? children(control) : children}
      <FieldMessage id={id} hint={hint} error={error} />
    </div>
  );
}

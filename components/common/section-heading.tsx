import { cn } from "@/lib/utils";
import { Count } from "@/components/common/count";

const styles = {
  2: "text-base font-semibold tracking-tight",
  3: "text-sm font-semibold tracking-tight",
  4: "text-xs font-medium text-muted-foreground",
};

type SectionHeadingProps = React.ComponentProps<"h2"> & {
  level?: keyof typeof styles;
  count?: React.ReactNode;
};

export function SectionHeading({ level = 2, count, className, children, ...props }: SectionHeadingProps) {
  const Heading = `h${level}` as const;
  return (
    <Heading className={cn("flex items-center gap-2", styles[level], className)} {...props}>
      {children}
      {count !== undefined && <Count className="font-normal">{count}</Count>}
    </Heading>
  );
}

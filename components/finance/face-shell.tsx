import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";
import type { BankId } from "@/lib/types";
import { bankFace, bankNameOf } from "@/lib/banks";
import { BrandLogo } from "@/components/brand/brand-logo";

const faceShell = cva(
  "@container relative isolate flex aspect-[1.586/1] w-full flex-col justify-between overflow-hidden rounded-2xl text-face-foreground shadow-card ring-1 ring-face-foreground/10 select-none ring-inset",
  {
    variants: {
      side: {
        front: "p-5",
        back: "gap-1.5 p-3 outline-none @[19rem]:p-4",
      },
    },
    defaultVariants: { side: "front" },
  }
);

type FaceShellProps = {
  bank?: BankId;
  bankName?: string;
  tint?: string;
  side?: "front" | "back";
  sheen?: boolean;
  as?: "div" | "span";
} & React.ComponentProps<"div">;

export function FaceShell({ bank = "other", bankName, tint, side = "front", sheen = side === "front", as, className, children, ...props }: FaceShellProps) {
  const Tag = (as ?? "div") as "div";
  return (
    <Tag className={cn(faceShell({ side }), tint ?? bankFace(bank, bankName), className)} {...props}>
      {sheen && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-br from-face-foreground/14 via-face-foreground/0 to-face-foreground/0"
        />
      )}
      {children}
    </Tag>
  );
}

type FaceLogoProps = { bank: BankId; bankName?: string } & Omit<React.ComponentProps<"span">, "children">;

export function FaceLogo({ bank, bankName, className, ...props }: FaceLogoProps) {
  return <BrandLogo source={{ bank, bankName }} tone="face" size="md" className={className} {...props} />;
}

type FaceHeaderProps = {
  bank: BankId;
  bankName?: string;
  title?: string;
  subtitle?: string;
  trailing?: React.ReactNode;
  as?: "div" | "span";
};

export function FaceHeader({ bank, bankName, title, subtitle, trailing, as }: FaceHeaderProps) {
  const Tag = (as ?? "div") as "div";
  const Line = (as ?? "div") as "span";
  return (
    <Tag className="flex items-center gap-3">
      <FaceLogo bank={bank} bankName={bankName} />
      <Tag className="min-w-0 flex-1">
        <Line className="block truncate text-sm font-semibold tracking-tight">{title ?? bankNameOf(bank, bankName)}</Line>
        {subtitle && <Line className="block truncate text-xs text-face-foreground/80">{subtitle}</Line>}
      </Tag>
      {trailing}
    </Tag>
  );
}

"use client";

import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { pageTitle } from "@/lib/nav";

export function PageTitle({ className, ...props }: React.ComponentProps<"h1">) {
  const pathname = usePathname();

  return (
    <h1 className={cn("truncate text-lg font-semibold tracking-tight md:text-xl", className)} {...props}>
      {pageTitle(pathname)}
    </h1>
  );
}

"use client";

import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import SettingsSectionLoading from "@/app/(app)/settings/[section]/loading";

export function SettingsSkeleton() {
  const atRoot = usePathname() === "/settings";

  return (
    <div className="mx-auto grid max-w-5xl lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
      <div className={cn("flex-col gap-6 lg:flex lg:gap-5", atRoot ? "flex" : "hidden")} aria-busy="true" aria-label="Loading settings">
        {[0, 1, 2].map((group) => (
          <div key={group} className="flex flex-col gap-2.5 lg:gap-1">
            <Skeleton className="ml-1 h-4 w-20" />
            <div className="divide-y rounded-xl border bg-card shadow-card lg:divide-y-0 lg:border-0 lg:bg-transparent lg:shadow-none">
              {[0, 1].map((row) => (
                <div key={row} className="flex min-h-16 items-center gap-3 px-4 py-3 lg:min-h-9 lg:gap-2.5 lg:px-2.5 lg:py-0">
                  <Skeleton className="size-9 shrink-0 rounded-lg lg:size-4 lg:rounded-sm" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-3 w-48 max-w-full lg:hidden" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className={cn("min-w-0 max-w-2xl", atRoot && "hidden lg:block")}>
        <SettingsSectionLoading />
      </div>
    </div>
  );
}

import { Skeleton } from "@/components/ui/skeleton";

export default function ImportantDatesLoading() {
  return (
    <div className="space-y-6 md:space-y-8" aria-busy="true" aria-label="Loading your important dates">
      <div className="space-y-4">
        <div className="flex h-11 items-center gap-4 border-b">
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="flex items-end justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-4 w-32" />
          </div>
          <Skeleton className="h-11 w-28 md:h-9" />
        </div>
        <Skeleton className="h-11 w-full md:h-9" />
      </div>
      {[2, 4].map((rows, group) => (
        <div key={group} className="space-y-2.5">
          <Skeleton className="h-4 w-20" />
          <div className="divide-y rounded-xl border bg-card shadow-card">
            {Array.from({ length: rows }, (_, row) => (
              <div key={row} className="flex min-h-15 items-center gap-3 px-3">
                <Skeleton className="size-9 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-2/5" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-3 w-14" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

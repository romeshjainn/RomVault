import { Skeleton } from "@/components/ui/skeleton";

export default function VehicleLoading() {
  return (
    <div className="space-y-6 md:space-y-8" aria-busy="true" aria-label="Loading your garage">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-4 w-56" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-11 w-28 md:h-9" />
            <Skeleton className="h-11 w-32 max-md:hidden md:h-9" />
          </div>
        </div>
        <div className="-mx-4 flex gap-3 overflow-hidden px-4 md:mx-0 md:px-0 lg:gap-4">
          {[0, 1, 2].map((card) => (
            <div
              key={card}
              className="shrink-0 basis-[85%] overflow-hidden rounded-xl border bg-card shadow-card sm:basis-[calc((100%-0.75rem)/2)] lg:basis-[calc((100%-2rem)/3)]"
            >
              <Skeleton className="h-20 rounded-none" />
              <div className="space-y-3 p-4">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-4 w-44" />
                <Skeleton className="h-6 w-28" />
                <Skeleton className="h-4 w-48" />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-6 border-t pt-6 md:pt-8">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-6 w-48" />
          <div className="flex gap-2">
            <Skeleton className="h-11 w-20 md:h-9" />
            <Skeleton className="size-11 md:size-9" />
          </div>
        </div>
        <div className="space-y-2.5">
          <Skeleton className="h-5 w-24" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[0, 1, 2, 3].map((tile) => (
              <Skeleton key={tile} className="h-14 rounded-xl" />
            ))}
          </div>
        </div>
        <div className="space-y-2.5">
          <Skeleton className="h-5 w-24" />
          <div className="divide-y rounded-xl border bg-card">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="flex items-center gap-3 px-4 py-3">
                <Skeleton className="size-9 rounded-lg" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-28" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-2.5">
          <Skeleton className="h-5 w-32" />
          <div className="grid gap-2 sm:grid-cols-2">
            <Skeleton className="h-14 rounded-xl" />
            <Skeleton className="h-14 rounded-xl" />
          </div>
        </div>
        <div className="space-y-2.5">
          <Skeleton className="h-5 w-20" />
          <div className="divide-y rounded-xl border bg-card px-4">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="flex min-h-12 items-center gap-2.5 py-3">
                <Skeleton className="size-4" />
                <Skeleton className="h-4 w-36" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

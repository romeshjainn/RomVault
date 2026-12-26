import { Skeleton } from "@/components/ui/skeleton";

export default function NotesLoading() {
  return (
    <div className="space-y-6 md:space-y-8" aria-busy="true" aria-label="Loading your notes">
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
          <Skeleton className="size-11 sm:w-28 md:h-9" />
        </div>
        <Skeleton className="h-13 w-full rounded-xl md:h-12" />
        <div className="space-y-2">
          <div className="flex gap-2">
            <Skeleton className="h-11 flex-1 md:h-9" />
            <Skeleton className="h-11 w-28 md:h-9" />
          </div>
          <Skeleton className="h-12 w-80 max-w-full rounded-lg md:h-9 md:w-96" />
        </div>
      </div>
      <div className="space-y-2.5">
        <Skeleton className="h-4 w-16" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
          {[0, 1, 2, 3, 4, 5].map((card) => (
            <div key={card} className="space-y-3 rounded-xl border bg-card p-4 shadow-card">
              <div className="flex items-center gap-2.5">
                <Skeleton className="size-8 rounded-lg" />
                <Skeleton className="h-3 w-12" />
              </div>
              <Skeleton className="h-4 w-3/5" />
              <div className="space-y-1.5">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-4/5" />
              </div>
              <div className="flex items-center justify-between">
                <div className="flex gap-1.5">
                  <Skeleton className="h-6 w-14" />
                  <Skeleton className="h-6 w-12" />
                </div>
                <Skeleton className="h-3 w-12" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

import { Skeleton } from "@/components/ui/skeleton";

export default function SettingsSectionLoading() {
  return (
    <div className="space-y-3 md:space-y-4" aria-busy="true" aria-label="Loading settings">
      <div className="flex items-start gap-3.5 lg:items-center">
        <Skeleton className="size-7 shrink-0 rounded-lg lg:size-10 lg:rounded-xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
      </div>
      <div className="divide-y rounded-xl border bg-card shadow-card">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex items-center justify-between gap-4 px-4 py-3.5 md:px-5">
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48 max-w-full" />
            </div>
            <Skeleton className="h-11 w-20 shrink-0 md:h-9" />
          </div>
        ))}
      </div>
    </div>
  );
}

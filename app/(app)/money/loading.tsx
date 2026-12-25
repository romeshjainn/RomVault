import { Skeleton } from "@/components/ui/skeleton";

export default function MoneyLoading() {
  return (
    <div className="space-y-4 md:space-y-6" aria-busy="true" aria-label="Loading your money">
      <div className="rounded-2xl border bg-card p-4 shadow-card md:p-5">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-3 h-8 w-52" />
        <Skeleton className="mt-4 h-4 w-40" />
        <div className="mt-4 flex gap-2">
          {[0, 1, 2].map((action) => (
            <Skeleton key={action} className="h-14 flex-1 md:h-9 md:w-28 md:flex-none" />
          ))}
        </div>
      </div>
      <Skeleton className="h-12 w-full sm:w-72 md:h-9" />
      <Skeleton className="h-5 w-32" />
      <div className="space-y-2">
        {[0, 1, 2, 3, 4, 5].map((section) => (
          <div key={section} className="flex min-h-14 items-center gap-3 rounded-xl border bg-card px-4 shadow-card md:px-5">
            <Skeleton className="size-8 rounded-lg" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="ml-auto h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

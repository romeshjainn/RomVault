import { Skeleton } from "@/components/ui/skeleton";
import { AccountDetailSkeleton } from "@/components/finance/account-detail-skeleton";

export default function DebitCardsLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading your cards">
      <Skeleton className="h-13 w-full rounded-xl sm:w-72 md:h-11" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-4 w-48" />
        </div>
        <Skeleton className="h-11 w-28 max-md:hidden md:h-9" />
      </div>
      <div className="space-y-2">
        <div className="-mx-4 md:mx-0">
          <div className="flex gap-3 overflow-hidden px-[calc(50%-var(--strip-item)/2)] py-2 md:pr-[calc(100%-var(--strip-item)-0.25rem)] md:pl-1 [--strip-item:min(20rem,78vw)]">
            {[0, 1, 2].map((card) => (
              <div key={card} className="w-(--strip-item) shrink-0">
                <Skeleton className="aspect-[1.586/1] w-full rounded-2xl" />
                <div className="mt-2.5 flex justify-between px-1">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-16" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex min-h-8 items-center justify-center md:justify-start">
          <Skeleton className="h-1.5 w-20 rounded-full" />
        </div>
      </div>
      <AccountDetailSkeleton>
        <div className="flex items-center gap-3">
          <Skeleton className="size-7 rounded-md" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-40" />
          </div>
        </div>
      </AccountDetailSkeleton>
    </div>
  );
}

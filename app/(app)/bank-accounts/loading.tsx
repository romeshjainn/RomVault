import { Skeleton } from "@/components/ui/skeleton";
import { AccountDetailSkeleton } from "@/components/finance/account-detail-skeleton";

export default function BankAccountsLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading your bank accounts">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-4 w-52" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-11 w-36 md:h-9" />
          <Skeleton className="h-11 w-32 max-md:hidden md:h-9" />
        </div>
      </div>

      <div className="space-y-2">
        <div className="-mx-4 md:mx-0">
          <div className="flex gap-3 overflow-hidden px-[calc(50%-var(--bank-card)/2)] py-2 md:pr-[calc(100%-var(--bank-card)-0.25rem)] md:pl-1 [--bank-card:min(20rem,78vw)]">
            <Skeleton className="h-48 w-(--bank-card) shrink-0 rounded-2xl" />
            <Skeleton className="h-48 w-(--bank-card) shrink-0 scale-95 rounded-2xl opacity-80" />
          </div>
        </div>
        <div className="flex min-h-8 items-center justify-center md:justify-start">
          <Skeleton className="h-1.5 w-20 rounded-full" />
        </div>
      </div>

      <AccountDetailSkeleton>
        <div className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-3 w-32" />
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="h-6 w-9 rounded-sm" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-40" />
          </div>
        </div>
      </AccountDetailSkeleton>
    </div>
  );
}

import { Skeleton } from "@/components/ui/skeleton";

type AccountDetailSkeletonProps = { children: React.ReactNode };

export function AccountDetailSkeleton({ children }: AccountDetailSkeletonProps) {
  return (
    <div className="divide-y rounded-xl border bg-card shadow-card">
      <div className="flex items-center gap-3 px-4 py-4 md:px-5">
        <Skeleton className="size-12 rounded-xl" />
        <div className="flex-1 space-y-1.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-44" />
        </div>
        <div className="flex gap-1">
          <Skeleton className="size-11 md:size-9" />
          <Skeleton className="size-11 md:size-9" />
        </div>
      </div>
      <div className="space-y-4 px-4 py-4 md:px-5">
        <Skeleton className="h-4 w-24" />
        {children}
      </div>
      <div className="space-y-4 px-4 py-4 md:px-5">
        <Skeleton className="h-4 w-36" />
        {[0, 1, 2].map((row) => (
          <div key={row} className="space-y-1.5 py-1">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-40" />
          </div>
        ))}
      </div>
    </div>
  );
}

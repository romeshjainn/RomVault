"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { plural } from "@/lib/format";
import { ErrorLogSection } from "@/components/about/error-log-section";
import { MigrationsSection } from "@/components/about/migrations-section";

export function AdvancedSection({ children }: { children?: React.ReactNode }) {
  const [pending, setPending] = useState(0);
  const [errors, setErrors] = useState(0);
  const counts = [pending > 0 && `${plural(pending, "migration")} pending`, errors > 0 && plural(errors, "error")].filter(Boolean).join(" · ");

  return (
    <details className="group">
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-xl border bg-card px-4 py-2.5 shadow-card outline-none focus-visible:ring-2 focus-visible:ring-ring md:px-5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-sm font-medium">Advanced</span>
          <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">{counts || "Migrations, error log and technical details"}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-6 pt-4">
        <MigrationsSection onPendingChange={setPending} />
        <ErrorLogSection onCountChange={setErrors} />
        {children}
      </div>
    </details>
  );
}

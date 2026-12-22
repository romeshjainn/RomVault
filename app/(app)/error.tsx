"use client";

import { useEffect } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { logError } from "@/lib/diagnostics/error-log";
import { markBootFailed } from "@/lib/ota/updater";
import { Button } from "@/components/ui/button";

type ErrorProps = {
  error: unknown;
  retry: () => void;
};

function errorDigest(error: unknown) {
  if (error instanceof Error) {
    const digest = (error as Error & { digest?: unknown }).digest;
    if (typeof digest === "string") return digest;
  }
  return undefined;
}

const CHUNK_ERROR = /loading (css )?chunk|failed to load chunk|dynamically imported module|importing a module script failed/i;

function isChunkLoadError(error: unknown) {
  return error instanceof Error && (error.name === "ChunkLoadError" || CHUNK_ERROR.test(error.message));
}

export default function AppError({ error, retry }: ErrorProps) {
  const digest = errorDigest(error);
  const chunkFailed = isChunkLoadError(error);

  useEffect(() => {
    markBootFailed();
    logError("boundary:app", error);
  }, [error]);

  return (
    <section
      role="alert"
      className="flex flex-col items-center rounded-xl border border-dashed bg-subtle px-6 py-12 text-center md:py-16"
    >
      <span className="flex size-12 items-center justify-center rounded-xl border bg-card text-muted-foreground shadow-card">
        <TriangleAlert className="size-6" aria-hidden />
      </span>
      <h2 className="mt-4 text-base font-semibold tracking-tight">Something went wrong</h2>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        {chunkFailed
          ? "Part of the app couldn't be downloaded, often because Vault was just updated. Your encrypted data is unaffected. Reload to continue."
          : "This section couldn't load. Your encrypted data is unaffected — try again, or head back to Home."}
      </p>
      {digest ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Reference <span className="font-mono tabular-nums">{digest}</span>
        </p>
      ) : null}
      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <Button className="h-11 px-4 md:h-10" onClick={() => (chunkFailed ? window.location.reload() : retry())}>
          <RotateCcw aria-hidden />
          {chunkFailed ? "Reload" : "Try again"}
        </Button>
        <Button asChild variant="outline" className="h-11 px-4 md:h-10">
          <Link href="/">Go to Home</Link>
        </Button>
      </div>
    </section>
  );
}

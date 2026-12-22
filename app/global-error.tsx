"use client";

import { useEffect, useLayoutEffect } from "react";
import { Geist_Mono, Manrope } from "next/font/google";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { logError } from "@/lib/diagnostics/error-log";
import { markBootFailed } from "@/lib/ota/updater";
import { Button } from "@/components/ui/button";
import "./globals.css";

const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

type GlobalErrorProps = {
  error: unknown;
  retry: () => void;
};

function resolveDark() {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem("theme");
  } catch {
    stored = null;
  }
  if (stored === "light") return false;
  if (stored === "dark") return true;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function errorDigest(error: unknown) {
  if (error instanceof Error) {
    const digest = (error as Error & { digest?: unknown }).digest;
    if (typeof digest === "string") return digest;
  }
  return undefined;
}

export default function GlobalError({ error, retry }: GlobalErrorProps) {
  const digest = errorDigest(error);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", resolveDark());
  }, []);

  useEffect(() => {
    markBootFailed();
    logError("boundary:global", error);
  }, [error]);

  return (
    <html lang="en" suppressHydrationWarning className={`${manrope.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col items-center justify-center bg-background px-4 py-12 text-foreground">
        <title>Something went wrong · Vault</title>
        <main
          role="alert"
          className="flex w-full max-w-md flex-col items-center rounded-xl border bg-card px-6 py-12 text-center shadow-card"
        >
          <span className="flex size-12 items-center justify-center rounded-xl border bg-subtle text-muted-foreground">
            <TriangleAlert className="size-6" aria-hidden />
          </span>
          <h1 className="mt-4 text-xl font-semibold tracking-tight">Vault hit an unexpected error</h1>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Your encrypted data is unaffected. Try again, or reload the page.
          </p>
          {digest ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Reference <span className="font-mono tabular-nums">{digest}</span>
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button className="h-11 px-4 md:h-10" onClick={() => retry()}>
              <RotateCcw aria-hidden />
              Try again
            </Button>
            <Button variant="outline" className="h-11 px-4 md:h-10" onClick={() => window.location.reload()}>
              Reload
            </Button>
          </div>
        </main>
      </body>
    </html>
  );
}

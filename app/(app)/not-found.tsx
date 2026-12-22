import Link from "next/link";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <section className="flex flex-col items-center rounded-xl border border-dashed bg-subtle px-6 py-12 text-center md:py-16">
      <span className="flex size-12 items-center justify-center rounded-xl border bg-card text-muted-foreground shadow-card">
        <SearchX className="size-6" aria-hidden />
      </span>
      <h2 className="mt-4 text-base font-semibold tracking-tight">Page not found</h2>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        This section doesn&apos;t exist. Use the navigation or head back to Home.
      </p>
      <Button asChild className="mt-6 h-11 px-4 md:h-10">
        <Link href="/">Go to Home</Link>
      </Button>
    </section>
  );
}

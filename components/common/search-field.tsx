"use client";

import { useEffect, useRef } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type SearchFieldProps = Omit<React.ComponentProps<typeof Input>, "type" | "value" | "onChange" | "size" | "ref"> & {
  value: string;
  onValueChange: (value: string) => void;
  shortcut?: boolean;
  size?: "default" | "lg";
  containerClassName?: string;
};

export function SearchField({ value, onValueChange, shortcut = false, size = "default", containerClassName, className, ...props }: SearchFieldProps) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!shortcut) return;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.key !== "/" || event.defaultPrevented || event.metaKey || event.ctrlKey || target.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      event.preventDefault();
      ref.current?.focus();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcut]);

  return (
    <div className={cn("relative", containerClassName)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        ref={ref}
        type="search"
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        autoComplete="off"
        enterKeyHint="search"
        className={cn(
          "h-11 bg-card pr-11 pl-9 text-base md:pr-9 md:text-sm [&::-webkit-search-cancel-button]:hidden",
          size === "default" && "md:h-9",
          className,
        )}
        {...props}
      />
      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => {
            onValueChange("");
            ref.current?.focus();
          }}
          aria-label="Clear search"
          className="absolute inset-y-0 right-0 my-auto size-11 text-muted-foreground active:not-aria-[haspopup]:translate-y-0 md:right-1 md:size-7"
        >
          <X aria-hidden />
        </Button>
      ) : (
        shortcut && (
          <kbd aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border bg-muted px-1.5 font-mono text-xs leading-5 text-muted-foreground lg:block">
            /
          </kbd>
        )
      )}
    </div>
  );
}

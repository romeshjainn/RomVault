"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";
import { cn } from "@/lib/utils";
import { useModifierLabel } from "@/lib/use-apple-platform";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { SidebarNav } from "@/components/layout/sidebar-nav";

const STORAGE_KEY = "vault-sidebar-collapsed";
const CHANGE_EVENT = "vault-sidebar-change";
const SIDEBAR_QUERY = "(min-width: 1024px)";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

function readCollapsed() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function setCollapsed(value: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  } catch {}
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function AppSidebar() {
  const collapsed = useSyncExternalStore(
    subscribe,
    readCollapsed,
    () => false
  );
  const toggle = () => setCollapsed(!collapsed);
  const modifier = useModifierLabel();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const typing = target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select"));
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b" && !typing && window.matchMedia(SIDEBAR_QUERY).matches) {
        event.preventDefault();
        setCollapsed(!readCollapsed());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const shortcut = (
    <kbd data-slot="kbd" className="rounded-sm bg-background/15 px-1 font-mono text-xs">
      {modifier}B
    </kbd>
  );

  return (
    <TooltipProvider delayDuration={200}>
      <aside
        data-collapsed={collapsed}
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex",
          collapsed ? "w-16" : "w-64"
        )}
      >
        <div className={cn("flex h-16 shrink-0 items-center gap-2 px-3", collapsed && "justify-center")}>
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={toggle}
                  aria-label="Expand sidebar"
                  className="group/brand relative flex size-10 items-center justify-center rounded-lg outline-none transition-colors duration-150 hover:bg-sidebar-accent/60 focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                >
                  <BrandMark className="transition-opacity duration-150 group-hover/brand:opacity-0 group-focus-visible/brand:opacity-0 pointer-coarse:opacity-0" />
                  <PanelLeftOpen
                    className="absolute size-4 text-sidebar-foreground opacity-0 transition-opacity duration-150 group-hover/brand:opacity-100 group-focus-visible/brand:opacity-100 pointer-coarse:opacity-100"
                    aria-hidden
                  />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" sideOffset={10}>
                Expand sidebar {shortcut}
              </TooltipContent>
            </Tooltip>
          ) : (
            <>
              <Link
                href="/"
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
              >
                <BrandMark />
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate text-sm font-semibold tracking-tight">Vault</span>
                  <span className="truncate text-xs text-muted-foreground">Personal</span>
                </span>
              </Link>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={toggle}
                    aria-label="Collapse sidebar"
                    className="text-muted-foreground hover:text-sidebar-foreground"
                  >
                    <PanelLeftClose className="size-4" aria-hidden />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={8}>
                  Collapse sidebar {shortcut}
                </TooltipContent>
              </Tooltip>
            </>
          )}
        </div>
        <SidebarNav
          collapsed={collapsed}
          className="flex-1 overflow-x-hidden overflow-y-auto px-3 pt-2 pb-4"
        />
      </aside>
    </TooltipProvider>
  );
}

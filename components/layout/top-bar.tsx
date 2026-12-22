import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountButton } from "@/components/layout/account-button";
import { CommandSearch } from "@/components/layout/command-search";
import { MobileNavSheet } from "@/components/layout/mobile-nav";
import { PageTitle } from "@/components/layout/page-title";
import { PrivacyToggle } from "@/components/layout/privacy-toggle";
import { TopBarAdd } from "@/components/layout/top-bar-add";
import { VaultSyncIndicator } from "@/components/layout/vault-sync-indicator";

export function TopBar() {
  return (
    <header className="sticky top-0 z-20 bg-background pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-1 px-4 md:h-16 md:gap-2 md:px-6 lg:px-8">
        <MobileNavSheet>
          <Button variant="ghost" size="icon" className="-ml-2 hidden size-11 md:inline-flex lg:hidden" aria-label="Open navigation">
            <Menu className="size-5" aria-hidden />
          </Button>
        </MobileNavSheet>

        <PageTitle className="min-w-0 shrink-0 md:max-w-48 lg:w-56 lg:max-w-none" />

        <div className="flex min-w-0 flex-1 justify-end md:justify-center">
          <CommandSearch className="md:w-full md:max-w-md" />
        </div>

        <div className="flex items-center gap-1 md:ml-2">
          <VaultSyncIndicator />
          <TopBarAdd />
          <PrivacyToggle />
          <AccountButton />
        </div>

      </div>
    </header>
  );
}

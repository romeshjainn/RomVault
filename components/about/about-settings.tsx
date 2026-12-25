"use client";

import { AdvancedSection } from "@/components/about/advanced-section";
import { DataUpdatesSection } from "@/components/about/data-updates-section";
import { useSchemaStatuses } from "@/components/about/use-schema-statuses";
import { AndroidAppSettings } from "@/components/settings/android-app-settings";
import { AppUpdate } from "@/components/settings/app-update";

export function AboutSettings({ children }: { children?: React.ReactNode }) {
  const schema = useSchemaStatuses();

  return (
    <>
      <AppUpdate />
      <DataUpdatesSection schema={schema} />
      <AndroidAppSettings />
      <AdvancedSection schema={schema}>{children}</AdvancedSection>
    </>
  );
}

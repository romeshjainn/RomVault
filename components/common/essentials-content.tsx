"use client";

import { useState } from "react";
import { FileText, Printer, TriangleAlert } from "lucide-react";
import { usePersonalDetails } from "@/lib/personal/context";
import { useVault } from "@/lib/vault-store";
import { EmptyState } from "@/components/common/empty-state";
import { EssentialRow } from "@/components/common/essential-row";
import { essentialGroups } from "@/components/common/essentials";
import { EssentialsPrintPage } from "@/components/common/essentials-print-page";
import { SectionHeading } from "@/components/common/section-heading";
import { Button } from "@/components/ui/button";

type CapacitorWindow = Window & { Capacitor?: { isNativePlatform?: () => boolean } };

function toggled(current: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(current);
  if (!next.delete(id)) next.add(id);
  return next;
}

export function EssentialsContent() {
  const state = useVault();
  const details = usePersonalDetails();
  const groups = essentialGroups(state, details);
  const [changed, setChanged] = useState<ReadonlySet<string>>(new Set());
  const [full, setFull] = useState<ReadonlySet<string>>(new Set());
  const canPrint = (window as CapacitorWindow).Capacitor?.isNativePlatform?.() !== true;

  if (groups.length === 0)
    return (
      <EmptyState
        icon={FileText}
        title="Nothing to include yet"
        description="Add your personal details, ID documents, insurance or a vehicle and they'll be listed here."
      />
    );

  const selected = groups
    .map((group) => ({ ...group, fields: group.fields.filter((field) => field.suggested !== changed.has(field.id)) }))
    .filter((group) => group.fields.length > 0);

  return (
    <div className="space-y-5">
      <p className="flex items-start gap-2 rounded-lg border bg-subtle px-3 py-2.5 text-sm">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        A printed or saved copy isn&apos;t encrypted. Anyone who finds it can read it, so keep it somewhere safe.
      </p>
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title} className="space-y-1.5">
          <SectionHeading level={3}>{group.title}</SectionHeading>
          <ul className="divide-y rounded-lg border bg-card">
            {group.fields.map((field) => (
              <EssentialRow
                key={field.id}
                field={field}
                included={field.suggested !== changed.has(field.id)}
                full={full.has(field.id)}
                onIncludedChange={() => setChanged((current) => toggled(current, field.id))}
                onFullChange={() => setFull((current) => toggled(current, field.id))}
              />
            ))}
          </ul>
        </section>
      ))}
      <p className="text-xs text-muted-foreground">Numbers print the way they look here. Your choices aren&apos;t saved or sent anywhere.</p>
      {canPrint ? (
        <Button className="h-11 w-full md:h-9" disabled={selected.length === 0} onClick={() => window.print()}>
          <Printer aria-hidden />
          Print or save as PDF
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">To print this, open Vault in a browser.</p>
      )}
      {canPrint && <EssentialsPrintPage groups={selected} full={full} />}
    </div>
  );
}

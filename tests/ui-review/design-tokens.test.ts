import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DESIGN_FORBIDDEN: Record<string, RegExp> = {
  "arbitrary text size": /text-\[\d[\d.]*(?:px|rem)\]/g,
  "arbitrary radius": /rounded(?:-[a-z]+)?-\[/g,
  "sm:h-": /\bsm:h-/g,
  "bare animate-spin": /(?<!motion-safe:)\banimate-spin\b/g,
  "hex colour": /[\"'\[]#[0-9a-fA-F]{6}\b/g,
  "tone alpha above /10": /\bbg-(?:success|warning|info|destructive)\/(?:1[1-9]|[2-9]\d)\b/g,
};

const ALLOWED: Record<string, Record<string, number>> = {
  "app/layout.tsx": {"hex colour": 2},
  "app/manifest.ts": {"hex colour": 2},
  "app/s/[token]/_components/share-viewer-skeleton.tsx": {"sm:h-": 1},
  "app/s/[token]/_components/shared-files.tsx": {"sm:h-": 2},
  "components/brand/brand-logo.tsx": {"arbitrary text size": 1},
  "components/cards/card-network-mark.tsx": {"arbitrary radius": 2},
  "components/dashboard/bill-alerts.tsx": {"tone alpha above /10": 1},
  "components/debit-cards/debit-card-form.tsx": {"arbitrary text size": 1},
  "components/documents/document-face.tsx": {"arbitrary text size": 2},
  "components/documents/document-preview.tsx": {"sm:h-": 1},
  "components/documents/document-row.tsx": {"arbitrary text size": 2},
  "components/layout/sidebar-nav.tsx": {"tone alpha above /10": 1},
  "components/layout/sync-status.tsx": {"tone alpha above /10": 1},
  "components/layout/theme-color-sync.tsx": {"hex colour": 2},
  "components/shared/share-status-badge.tsx": {"tone alpha above /10": 2},
  "components/ui/badge.tsx": {"tone alpha above /10": 2},
  "components/ui/button.tsx": {"arbitrary radius": 4, "tone alpha above /10": 3},
  "components/ui/dropdown-menu.tsx": {"tone alpha above /10": 1},
  "components/ui/input-group.tsx": {"arbitrary radius": 3},
  "components/ui/select.tsx": {"arbitrary radius": 1},
  "components/ui/sonner.tsx": {"bare animate-spin": 1},
  "components/ui/toggle-group.tsx": {"arbitrary radius": 1},
  "components/ui/toggle.tsx": {"arbitrary radius": 1},
  "components/ui/tooltip.tsx": {"arbitrary radius": 1},
  "components/vehicles/document-preview-sheet.tsx": {"sm:h-": 1},
  "components/vehicles/renewals-strip.tsx": {"arbitrary text size": 1},
};

const files = ["app", "components"].flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => join(root, name).replaceAll("\\", "/"))
);

describe("design token rules", () => {
  it("adds no violation beyond the per-file allowlist", () => {
    const offenders = files.flatMap((file) => {
      const source = readFileSync(file, "utf8");
      return Object.entries(DESIGN_FORBIDDEN).flatMap(([rule, pattern]) => {
        const count = source.match(pattern)?.length ?? 0;
        return count > (ALLOWED[file]?.[rule] ?? 0) ? [`${file}: ${rule} (${count})`] : [];
      });
    });
    expect(offenders).toEqual([]);
  });
});

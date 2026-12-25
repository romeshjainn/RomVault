"use client";

import { cn } from "@/lib/utils";
import { SegmentedControl } from "@/components/common/segmented-control";

export type CardView = "cards" | "list";

type CardViewSwitchProps = { value: CardView; count: number; onChange: (value: CardView) => void };

export function CardViewSwitch({ value, count, onChange }: CardViewSwitchProps) {
  return (
    <SegmentedControl
      label="View as"
      value={value}
      options={[
        { value: "cards", label: "Cards" },
        { value: "list", label: "List" },
      ]}
      onValueChange={onChange}
      className={cn(count < 4 && value === "cards" && "max-md:hidden")}
    />
  );
}

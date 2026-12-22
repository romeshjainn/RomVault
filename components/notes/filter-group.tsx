import { FilterChip } from "@/components/common/filter-chip";

type FilterGroupProps = {
  label: string;
  items: string[];
  active: string | null;
  onChange: (value: string | null) => void;
  render: (value: string) => string;
};

export function FilterGroup({ label, items, active, onChange, render }: FilterGroupProps) {
  return (
    <div role="group" aria-label={`Filter by ${label.toLowerCase()}`} className="space-y-1">
      <p className="px-1 text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-1">
        {items.map((item) => {
          const selected = active === item;
          return (
            <FilterChip key={item} active={selected} onClick={() => onChange(selected ? null : item)}>
              {render(item)}
            </FilterChip>
          );
        })}
      </div>
    </div>
  );
}

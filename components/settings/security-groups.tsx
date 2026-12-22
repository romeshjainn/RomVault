"use client";

const GROUPS = [
  { id: "security-unlock", label: "Unlock" },
  { id: "security-privacy", label: "Privacy" },
  { id: "security-devices", label: "Devices" },
  { id: "security-account", label: "Account" },
] as const;

type SecurityGroupId = (typeof GROUPS)[number]["id"];

function jumpTo(event: React.MouseEvent<HTMLAnchorElement>, id: SecurityGroupId) {
  const target = document.getElementById(id);
  if (!target) return;
  event.preventDefault();
  target.scrollIntoView({ block: "start" });
  target.focus({ preventScroll: true });
}

export function SecurityIndex() {
  return (
    <nav aria-label="Security sections" className="lg:sticky lg:top-16 lg:z-10 lg:bg-background lg:py-2">
      <ul className="flex gap-2 overflow-x-auto p-0.5 [scrollbar-width:none]">
        {GROUPS.map((group) => (
          <li key={group.id} className="shrink-0">
            <a
              href={`#${group.id}`}
              onClick={(event) => jumpTo(event, group.id)}
              className="flex h-11 items-center rounded-full border bg-card px-3.5 text-sm text-muted-foreground outline-none transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:px-3"
            >
              {group.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

type SecurityGroupProps = { id: SecurityGroupId; children: React.ReactNode };

export function SecurityGroup({ id, children }: SecurityGroupProps) {
  return (
    <section
      id={id}
      tabIndex={-1}
      aria-label={GROUPS.find((group) => group.id === id)?.label}
      className="scroll-mt-[calc(4.5rem+env(safe-area-inset-top))] space-y-3 outline-none md:space-y-4 lg:scroll-mt-32"
    >
      {children}
    </section>
  );
}

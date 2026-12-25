import {
  CalendarClock,
  Car,
  Contact,
  CreditCard,
  FileText,
  IndianRupee,
  KeyRound,
  Landmark,
  LayoutGrid,
  Link2,
  NotebookPen,
  ReceiptText,
  Settings,
  WalletCards,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  tint: string;
  addLabel?: string;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

export const navGroups: NavGroup[] = [
  {
    label: "Start",
    items: [
      { label: "Home", href: "/", icon: LayoutGrid, tint: "text-primary" },
      { label: "Bills & dates", href: "/notes/dates", icon: CalendarClock, tint: "text-cat-bill", addLabel: "Add bill or date" },
    ],
  },
  {
    label: "Documents & notes",
    items: [
      { label: "Documents", href: "/documents", icon: FileText, tint: "text-cat-document", addLabel: "Add document" },
      { label: "Shared links", href: "/shared", icon: Link2, tint: "text-cat-document" },
      { label: "Vehicles", href: "/vehicle", icon: Car, tint: "text-cat-vehicle", addLabel: "Add vehicle" },
      { label: "Notes", href: "/notes", icon: NotebookPen, tint: "text-cat-note", addLabel: "Add note" },
    ],
  },
  {
    label: "Money & cards",
    items: [
      { label: "Money", href: "/money", icon: IndianRupee, tint: "text-cat-money", addLabel: "Add wallet or investment" },
      { label: "Bank accounts", href: "/bank-accounts", icon: Landmark, tint: "text-cat-bank", addLabel: "Add bank account" },
      { label: "Debit cards", href: "/debit-cards", icon: WalletCards, tint: "text-cat-debit", addLabel: "Add debit card" },
      { label: "Credit cards", href: "/credit-cards", icon: CreditCard, tint: "text-cat-card", addLabel: "Add credit card" },
    ],
  },
  {
    label: "Sign-in & contacts",
    items: [
      { label: "Passwords", href: "/passwords", icon: KeyRound, tint: "text-cat-password", addLabel: "Add password" },
      { label: "Emails & mobile", href: "/emails-mobile", icon: Contact, tint: "text-cat-contact", addLabel: "Add email or mobile" },
    ],
  },
];

export type QuickAddItem = { label: string; href: string; icon: LucideIcon; tint: string };

export const quickAddMain: QuickAddItem[] = [
  { label: "Password", href: "/passwords?new=1", icon: KeyRound, tint: "text-cat-password" },
  { label: "Document", href: "/documents?new=1", icon: FileText, tint: "text-cat-document" },
  { label: "Bill", href: "/notes/dates?new=bill", icon: ReceiptText, tint: "text-cat-bill" },
  { label: "Note", href: "/notes?new=1", icon: NotebookPen, tint: "text-cat-note" },
  { label: "Credit card", href: "/credit-cards?new=1", icon: CreditCard, tint: "text-cat-card" },
  { label: "Date", href: "/notes/dates?new=1", icon: CalendarClock, tint: "text-cat-bill" },
];

export const quickAddMore: QuickAddItem[] = [
  { label: "Debit card", href: "/debit-cards?new=1", icon: WalletCards, tint: "text-cat-debit" },
  { label: "Bank account", href: "/bank-accounts?new=1", icon: Landmark, tint: "text-cat-bank" },
  { label: "Vehicle", href: "/vehicle?new=1", icon: Car, tint: "text-cat-vehicle" },
  { label: "Wallet or investment", href: "/money?new=1", icon: IndianRupee, tint: "text-cat-money" },
  { label: "Email or mobile number", href: "/emails-mobile?new=1", icon: Contact, tint: "text-cat-contact" },
];

export const settingsItem: NavItem = { label: "Settings", href: "/settings", icon: Settings, tint: "text-primary" };

export const allNavItems: NavItem[] = [...navGroups.flatMap((group) => group.items), settingsItem];

export const moduleNavItems: NavItem[] = navGroups.flatMap((group) => group.items).filter((item) => item.href !== "/");

function matchesPath(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function isActivePath(pathname: string, href: string) {
  if (!matchesPath(pathname, href)) return false;
  return !allNavItems.some((item) => item.href.length > href.length && matchesPath(pathname, item.href));
}

export function getNavItem(pathname: string) {
  return allNavItems.find((item) => isActivePath(pathname, item.href));
}

const NO_ADD_PATHS = ["/settings", "/money/update"];

export function hidesSectionAdd(pathname: string) {
  return NO_ADD_PATHS.some((href) => matchesPath(pathname, href));
}

const PAGE_TITLES: Record<string, string> = { "/money/update": "Quick update" };

export function pageTitle(pathname: string) {
  return PAGE_TITLES[pathname] ?? getNavItem(pathname)?.label ?? "Vault";
}

export function sectionAddItem(pathname: string): QuickAddItem | undefined {
  if (hidesSectionAdd(pathname)) return undefined;
  const item = getNavItem(pathname);
  if (!item?.addLabel) return undefined;
  return { label: item.addLabel, href: `${item.href}?new=1`, icon: item.icon, tint: item.tint };
}

export function navItemByHref(href: string) {
  const item = allNavItems.find((entry) => entry.href === href);
  if (!item) throw new Error(`Unknown nav item: ${href}`);
  return item;
}

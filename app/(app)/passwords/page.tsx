import type { Metadata } from "next";
import { PasswordsView } from "@/components/passwords/passwords-view";

export const metadata: Metadata = { title: "Passwords" };

const linkedFilters = ["attention", "weak", "reused", "old"] as const;

export default async function PasswordsPage({ searchParams }: PageProps<"/passwords">) {
  const { id, new: isNew, filter } = await searchParams;
  return <PasswordsView initialId={typeof id === "string" ? id : undefined} startAdding={isNew === "1"} initialFilter={linkedFilters.find((option) => option === filter)} />;
}

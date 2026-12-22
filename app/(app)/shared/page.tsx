import type { Metadata } from "next";
import { SharedView } from "@/components/shared/shared-view";

export const metadata: Metadata = { title: "Shared links" };

export default async function SharedPage({ searchParams }: PageProps<"/shared">) {
  const { id } = await searchParams;
  return <SharedView initialId={typeof id === "string" ? id : undefined} />;
}

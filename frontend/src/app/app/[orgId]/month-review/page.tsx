import type { Metadata } from "next";
import { MonthReviewPage } from "@/features/guidance/MonthReviewPage";

export const metadata: Metadata = { title: "Revue du mois" };
/** `?month=2026-12`; anything else shows the last finished month. The backend validates it again. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { month } = await searchParams;
  return <MonthReviewPage month={typeof month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined} />;
}

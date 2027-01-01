import { MonthSummary } from "@/features/personal/screens/MonthSummary";

/** The month comes from the URL (`?mois=2026-12`); only a finished month has a summary. */
export default async function PersonalSummary({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <MonthSummary requestedMonth={(await searchParams).mois} />;
}

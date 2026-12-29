import { Analysis } from "@/features/personal/screens/Analysis";

/** The month comes from the URL (`?mois=2026-12`); it is validated on the client against today in Lomé. */
export default async function PersonalAnalyse({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Analysis requestedMonth={(await searchParams).mois} />;
}

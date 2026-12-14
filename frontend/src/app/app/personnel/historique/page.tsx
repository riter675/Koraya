import { parseHistoryFilter } from "@/features/personal/history";
import { History } from "@/features/personal/screens/History";

/** The filter comes from the URL (validated, French parameter names); the backend applies it. */
export default async function PersonalHistory({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <History initial={parseHistoryFilter(await searchParams)} />;
}

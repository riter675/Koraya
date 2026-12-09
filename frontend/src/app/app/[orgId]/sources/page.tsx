import type { Metadata } from "next";
import { SourcesPage } from "@/features/financial-data/SourcesPage";

export const metadata: Metadata = { title: "Sources et comptes" };
export default function Page() { return <SourcesPage />; }

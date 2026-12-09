import type { Metadata } from "next";
import { ReconciliationPage } from "@/features/reconciliation/ReconciliationPage";

export const metadata: Metadata = { title: "Rapprochement" };
export default function Page() { return <ReconciliationPage />; }

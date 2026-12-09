import type { Metadata } from "next";
import { ExpenseDetail } from "@/features/expenses/ExpenseDetail";

export const metadata: Metadata = { title: "Dépense" };
export default function Page() { return <ExpenseDetail />; }

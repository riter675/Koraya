import type { Metadata } from "next";
import { EditExpense } from "@/features/expenses/ExpenseEditors";

export const metadata: Metadata = { title: "Modifier la dépense" };
export default function Page() { return <EditExpense />; }

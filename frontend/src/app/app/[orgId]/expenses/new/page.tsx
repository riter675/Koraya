import type { Metadata } from "next";
import { NewExpense } from "@/features/expenses/ExpenseEditors";

export const metadata: Metadata = { title: "Nouvelle dépense" };
export default function Page() { return <NewExpense />; }

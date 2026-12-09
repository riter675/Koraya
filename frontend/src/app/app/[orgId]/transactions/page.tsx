import type { Metadata } from "next";
import { TransactionsPage } from "@/features/transactions/TransactionsPage";

export const metadata: Metadata = { title: "Transactions importées" };
export default function Page() { return <TransactionsPage />; }

import type { Metadata } from "next";
import { SuppliersPage } from "@/features/expenses/SuppliersPage";

export const metadata: Metadata = { title: "Fournisseurs" };
export default function Page() { return <SuppliersPage />; }

import type { Metadata } from "next";
import { ImportDetail } from "@/features/imports/ImportDetail";

export const metadata: Metadata = { title: "Import" };
export default function Page() { return <ImportDetail />; }

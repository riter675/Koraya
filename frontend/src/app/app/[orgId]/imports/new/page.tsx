import type { Metadata } from "next";
import { NewImport } from "@/features/imports/NewImport";

export const metadata: Metadata = { title: "Importer un relevé" };
export default function Page() { return <NewImport />; }

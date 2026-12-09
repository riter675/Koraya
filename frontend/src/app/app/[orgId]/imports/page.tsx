import type { Metadata } from "next";
import { ImportsPage } from "@/features/imports/ImportsPage";

export const metadata: Metadata = { title: "Imports" };
export default function Page() { return <ImportsPage />; }

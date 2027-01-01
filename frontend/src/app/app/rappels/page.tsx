import type { Metadata } from "next";
import { PlainShell } from "@/components/shell/PlainShell";
import { RemindersPage } from "@/features/guidance/RemindersPage";

export const metadata: Metadata = { title: "Rappels" };
export default function Page() { return <PlainShell back={{ href: "/app", label: "Retour à l'espace" }}><RemindersPage /></PlainShell>; }

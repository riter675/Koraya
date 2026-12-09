import type { Metadata } from "next";
import { PlainShell } from "@/components/shell/PlainShell";
import { AccountPage } from "@/features/account/AccountPage";

export const metadata: Metadata = { title: "Mon compte" };

export default function Page() {
  return <PlainShell back={{ href: "/app", label: "Retour à l'espace" }}><AccountPage /></PlainShell>;
}

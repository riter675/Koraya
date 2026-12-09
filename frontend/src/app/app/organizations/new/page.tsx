import type { Metadata } from "next";
import { PlainShell } from "@/components/shell/PlainShell";
import { CreateOrganizationForm } from "@/features/organizations/CreateOrganizationForm";

export const metadata: Metadata = { title: "Créer une organisation" };

export default function Page() {
  return <PlainShell back={{ href: "/app", label: "Mes organisations" }}><CreateOrganizationForm /></PlainShell>;
}

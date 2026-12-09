import type { Metadata } from "next";
import { MfaForm } from "@/features/auth/MfaForm";

export const metadata: Metadata = { title: "Vérification en deux étapes", robots: { index: false } };

export default function MfaPage() {
  return <MfaForm />;
}

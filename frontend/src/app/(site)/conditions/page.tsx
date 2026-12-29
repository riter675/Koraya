import type { Metadata } from "next";
import { TERMS } from "@/features/legal/content";
import { LegalPage } from "@/features/legal/LegalPage";

export const metadata: Metadata = { title: TERMS.title, description: TERMS.description };

export default function TermsPage() {
  return <LegalPage text={TERMS} path="/conditions" />;
}

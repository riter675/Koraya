import type { Metadata } from "next";
import { PRIVACY } from "@/features/legal/content";
import { LegalPage } from "@/features/legal/LegalPage";

export const metadata: Metadata = { title: PRIVACY.title, description: PRIVACY.description };

export default function PrivacyPage() {
  return <LegalPage text={PRIVACY} path="/confidentialite" />;
}

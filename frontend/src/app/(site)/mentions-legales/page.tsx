import type { Metadata } from "next";
import { NOTICE } from "@/features/legal/content";
import { LegalPage } from "@/features/legal/LegalPage";

export const metadata: Metadata = { title: NOTICE.title, description: NOTICE.description };

export default function NoticePage() {
  return <LegalPage text={NOTICE} path="/mentions-legales" />;
}

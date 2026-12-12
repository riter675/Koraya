import type { Metadata } from "next";
import { Suspense } from "react";
import { PlainShell } from "@/components/shell/PlainShell";
import { PageLoader } from "@/components/ui/PageLoader";
import { HelpPage } from "@/features/help/HelpPage";

export const metadata: Metadata = { title: "Aide" };

export default function Page() {
  return (
    <PlainShell back={{ href: "/app", label: "Retour à l'espace" }}>
      <Suspense fallback={<PageLoader />}><HelpPage /></Suspense>
    </PlainShell>
  );
}

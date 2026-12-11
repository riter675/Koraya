import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { MfaForm } from "@/features/auth/MfaForm";
import { MFA_COOKIE, readMfa } from "@/lib/server/session";

export const metadata: Metadata = { title: "Vérification en deux étapes", robots: { index: false } };

/** Only reachable between the password step and the code step: without a pending challenge there is nothing to verify. */
export default async function MfaPage() {
  const pending = readMfa((await cookies()).get(MFA_COOKIE())?.value);
  if (!pending) redirect("/login");
  return <MfaForm />;
}

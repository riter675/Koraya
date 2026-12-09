import type { Metadata } from "next";
import { VerifyEmail } from "@/features/auth/VerifyEmail";

export const metadata: Metadata = { title: "Confirmer l'adresse e-mail", robots: { index: false }, referrer: "no-referrer" };

export default function VerifyEmailPage() {
  return <VerifyEmail />;
}

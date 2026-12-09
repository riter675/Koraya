import type { Metadata } from "next";
import { ResetPassword } from "@/features/auth/PasswordReset";

export const metadata: Metadata = { title: "Nouveau mot de passe", robots: { index: false }, referrer: "no-referrer" };

export default function Page() {
  return <ResetPassword />;
}

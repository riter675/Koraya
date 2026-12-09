import type { Metadata } from "next";
import { ForgotPassword } from "@/features/auth/PasswordReset";

export const metadata: Metadata = { title: "Mot de passe oublié", robots: { index: false } };

export default function Page() {
  return <ForgotPassword />;
}

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PlainShell } from "@/components/shell/PlainShell";
import { AccountPage } from "@/features/account/AccountPage";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";

export const metadata: Metadata = { title: "Mon compte" };

export default async function Page() {
  // The theme in use, so the picker renders the same choice on the server and in the browser.
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return <PlainShell back={{ href: "/app", label: "Retour à l'espace" }}><AccountPage theme={theme} /></PlainShell>;
}

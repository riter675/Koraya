import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { PersonalShell } from "@/components/personal/PersonalShell";
import { PersonalToastProvider } from "@/components/personal/PersonalToast";
import { Arrival } from "@/features/personal/screens/Arrival";
import { PersonalSpaceProvider } from "@/features/personal/space";
import { PERSONAL_THEME_COOKIE, parsePersonalTheme } from "@/features/personal/theme";
import { requirePersonalAccess } from "@/lib/server/personal";
import "./personal.css";

export const metadata: Metadata = { title: "Personnel", robots: { index: false, follow: false } };
const DARK = "#0c211b", LIGHT = "#fcfaf3";
/** The browser bars take the ground of the chosen theme; « Automatique » follows the phone. */
export async function generateViewport(): Promise<Viewport> {
  const theme = parsePersonalTheme((await cookies()).get(PERSONAL_THEME_COOKIE)?.value);
  return { themeColor: theme === "auto" ? [{ media: "(prefers-color-scheme: dark)", color: DARK }, { color: LIGHT }] : theme === "dark" ? DARK : LIGHT };
}

/**
 * KORAYA Personnel (D5): its own route, layout and theme. The server asks the backend first (D3): when the feature is
 * off this whole subtree answers 404. The Entreprise space (/app/[orgId]) shares nothing with it but the session.
 */
export default async function PersonalLayout({ children }: { children: ReactNode }) {
  const { space, arriving } = await requirePersonalAccess();
  const theme = parsePersonalTheme((await cookies()).get(PERSONAL_THEME_COOKIE)?.value);
  return (
    <div data-space="personal" data-personal-theme={theme}>
      <PersonalSpaceProvider space={space}>
        <PersonalToastProvider>
          {/* While arriving, every Personnel URL shows the arrival flow; navigation appears once an account exists. */}
          <PersonalShell spaceOpen={!arriving}>{arriving ? <Arrival space={space} /> : children}</PersonalShell>
        </PersonalToastProvider>
      </PersonalSpaceProvider>
    </div>
  );
}

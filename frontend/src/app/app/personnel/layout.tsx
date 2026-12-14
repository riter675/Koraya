import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { PersonalShell } from "@/components/personal/PersonalShell";
import { PersonalToastProvider } from "@/components/personal/PersonalToast";
import { PersonalSpaceProvider } from "@/features/personal/space";
import { PERSONAL_THEME_COOKIE, parsePersonalTheme } from "@/features/personal/theme";
import { requirePersonalAccess } from "@/lib/server/personal";
import "./personal.css";

export const metadata: Metadata = { title: "Personnel", robots: { index: false, follow: false } };
export const viewport: Viewport = { viewportFit: "cover", themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#0B1720" }, { color: "#F6F1E7" }] };

/**
 * KORAYA Personnel (D5): its own route, layout and theme. The server asks the backend first (D3): when the feature is
 * off this whole subtree answers 404. The Entreprise space (/app/[orgId]) shares nothing with it but the session.
 */
export default async function PersonalLayout({ children }: { children: ReactNode }) {
  const space = await requirePersonalAccess();
  const theme = parsePersonalTheme((await cookies()).get(PERSONAL_THEME_COOKIE)?.value);
  return (
    <div data-space="personal" data-personal-theme={theme}>
      <PersonalSpaceProvider space={space}>
        <PersonalToastProvider>
          <PersonalShell spaceOpen={space !== null}>{children}</PersonalShell>
        </PersonalToastProvider>
      </PersonalSpaceProvider>
    </div>
  );
}

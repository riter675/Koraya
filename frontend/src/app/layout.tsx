import type { Metadata, Viewport } from "next";
import { DM_Sans, IBM_Plex_Mono, Newsreader } from "next/font/google";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import { Providers } from "./providers";
import "./globals.css";

// Self-hosted at build time by next/font: no request to a third-party origin at runtime (CSP font-src 'self').
// Variable fonts: one file each covers every weight.
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", display: "swap" });
// Newsreader (titles, headline figures) loads in one upright style, without the optical-size axis or italics: less than
// half the weight of the full family. It and Plex Mono are not preloaded: on slow networks a preload would compete with
// the page's data (docs/personal/p3-7-finishing.md); the fallback serif shows until the browser fetches it.
const newsreader = Newsreader({ subsets: ["latin"], variable: "--font-newsreader", display: "swap", preload: false });
// The fr-FR thousands separator is a narrow no-break space (U+202F), drawn too thin by many faces: "1 650 000" reads
// as "1 650000". This one-glyph font (scripts/make-figure-space-font.py) supplies a 0.22 em space for U+202F only.
const figureSpace = localFont({
  src: "./fonts/figure-space.woff",
  variable: "--font-figure-space",
  display: "block",
  preload: true,
  fallback: [],
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+202F" }],
});
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap", preload: false });

export const metadata: Metadata = {
  title: { default: "KORAYA · Finance conçue pour vos ambitions", template: "%s · KORAYA" },
  description:
    "KORAYA centralise les relevés importés, rapproche les transactions, encadre les dépenses et garde une piste d'audit, pour les entreprises de la zone UEMOA.",
  applicationName: "KORAYA",
  // Name under the icon when the site is added to an iPhone home screen; it keeps opening as an ordinary page.
  appleWebApp: { capable: false, title: "KORAYA" },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: "#103F35", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page renders per request so the CSP nonce set by proxy.ts reaches Next's scripts.
  await connection();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="fr" data-theme={theme} className={`${figureSpace.variable} ${dmSans.variable} ${newsreader.variable} ${plexMono.variable}`}>
      <body className="min-h-dvh">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-sm focus:bg-surface focus:px-3 focus:py-2 focus:text-navy focus:shadow-overlay">
          Aller au contenu
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Inter, Manrope, Sora } from "next/font/google";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Providers } from "./providers";
import "./globals.css";

// Self-hosted at build time by next/font: no request to a third-party origin at runtime (CSP font-src 'self').
const manrope = Manrope({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-manrope", display: "swap" });
const sora = Sora({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-sora", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "KORAYA — Finance. Connected. Controlled.", template: "%s · KORAYA" },
  description:
    "KORAYA centralise les relevés importés, rapproche les transactions, encadre les dépenses et garde une piste d'audit, pour les entreprises de la zone UEMOA.",
  applicationName: "KORAYA",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: "#0B1F33", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page renders per request so the CSP nonce set by proxy.ts reaches Next's scripts.
  await connection();
  return (
    <html lang="fr" className={`${manrope.variable} ${sora.variable} ${inter.variable} ${plexMono.variable}`}>
      <body className="min-h-dvh">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-sm focus:bg-white focus:px-3 focus:py-2 focus:text-navy focus:shadow-overlay">
          Aller au contenu
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

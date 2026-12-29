import Link from "next/link";
import type { ReactNode } from "react";
import { KorayaLogo } from "@/components/brand/KorayaLogo";
import { SitePhoto } from "@/components/brand/SitePhoto";

/**
 * Frame for every authentication screen. Large screens: a dark green panel (statement, then a photograph with nothing
 * laid over it) beside the form. Below lg only the logo stays, so the form comes first on phones and tablets. The panel
 * is complementary content: the page's h1 stays the form's.
 */
export function AuthFrame({ title, intro, eyebrow, children, footer, wide = false }: {
  title: string;
  intro?: ReactNode;
  /** Small label above the title (e.g. "Inscription"). */
  eyebrow?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Wider column for longer forms (registration). */
  wide?: boolean;
}) {
  return (
    <div data-theme="signature" className="grid min-h-dvh bg-canvas text-ink lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)]">
      <aside aria-label="Présentation de KORAYA" className="k-dark hidden bg-hero text-on-hero lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="flex flex-col px-12 pt-10 pb-10 xl:px-16">
          <Link href="/" className="w-fit rounded-xs" aria-label="KORAYA, accueil"><KorayaLogo tone="dark" size={28} /></Link>
          <p className="mt-12 max-w-[12ch] font-display text-[3.25rem] leading-[1.04] tracking-[-0.015em] xl:text-[4rem]">D&apos;où vient ce chiffre ?</p>
          <p className="mt-5 max-w-[28rem] leading-relaxed text-hero-muted">Importé, déclaré ou estimé : chaque montant porte sa marque, pour votre argent comme pour celui de votre entreprise.</p>
        </div>
        <SitePhoto name="lome-photographe" decorative sizes="(min-width: 1024px) 47vw, 1px" className="min-h-0 w-full flex-1 object-[60%_35%]" />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="k-gutter pt-[calc(1rem+var(--k-safe-top))] lg:hidden">
          <Link href="/" className="inline-flex min-h-11 items-center rounded-xs" aria-label="KORAYA, accueil"><KorayaLogo size={28} /></Link>
        </header>
        <main id="main" className="flex flex-1 flex-col k-gutter py-8 lg:px-14">
          <div className={`mx-auto flex w-full ${wide ? "max-w-[30rem]" : "max-w-[25rem]"} flex-1 flex-col sm:justify-center lg:py-10`}>
            {eyebrow ? <p className="mb-2 text-sm font-bold text-link">{eyebrow}</p> : null}
            <h1 className="text-[2.25rem] leading-tight text-navy sm:text-[2.75rem]">{title}</h1>
            {intro ? <div className="mt-3 leading-relaxed text-muted">{intro}</div> : null}
            <div className="mt-8">{children}</div>
            {footer ? <div className="mt-8 border-t border-line pt-6 text-sm text-muted">{footer}</div> : null}
          </div>
        </main>
      </div>
    </div>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";
import { KorayaLogo } from "@/components/brand/KorayaLogo";
import { SitePhoto } from "@/components/brand/SitePhoto";

/**
 * Frame for every authentication screen: the form on a pane of glass. Large screens: the photograph fills the window behind
 * it, with the statement on a second pane. Below lg only the logo stays, over the estuary ground, so the form comes first
 * on phones and tablets. The statement is complementary content: the page's h1 stays the form's.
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
    <div data-theme="signature" className="k-ground grid min-h-dvh bg-canvas text-ink lg:grid-cols-[minmax(0,1fr)_minmax(0,38rem)]">
      <aside aria-label="Présentation de KORAYA" className="hidden text-navy lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:justify-end lg:p-4">
        <SitePhoto name="lome-photographe" decorative sizes="(min-width: 1024px) 100vw, 1px" className="fixed inset-0 size-full object-[60%_35%]" />
        <div className="k-glass relative flex max-w-[32rem] flex-col rounded-[26px] p-8 xl:p-10">
          <Link href="/" className="w-fit rounded-xs" aria-label="KORAYA, accueil"><KorayaLogo size={28} /></Link>
          <p className="mt-8 max-w-[12ch] font-display text-[2.75rem] leading-[1.04] tracking-[-0.015em] xl:text-[3.5rem]">D&apos;où vient ce chiffre ?</p>
          <p className="mt-5 max-w-[28rem] leading-relaxed text-muted">Importé, déclaré ou estimé : chaque montant porte sa marque, pour votre argent comme pour celui de votre entreprise.</p>
        </div>
      </aside>

      <div className="relative flex min-w-0 flex-col lg:p-4 lg:pl-0">
        <header className="k-gutter pt-[calc(1rem+var(--k-safe-top))] lg:hidden">
          <Link href="/" className="inline-flex min-h-11 items-center rounded-xs" aria-label="KORAYA, accueil"><KorayaLogo size={28} /></Link>
        </header>
        <main id="main" className="k-glass mx-3 mt-3 mb-[max(0.75rem,var(--k-safe-bottom))] flex flex-1 flex-col rounded-[26px] px-5 py-8 sm:mx-8 sm:px-10 lg:m-0 lg:px-14">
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

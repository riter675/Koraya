import Link from "next/link";
import type { ReactNode } from "react";
import { CapitalFlows } from "@/components/brand/CapitalFlows";
import { KorayaLogo } from "@/components/brand/KorayaLogo";

/**
 * Frame for every authentication screen. Large screens: two zones, the KORAYA identity on Midnight Navy (logo, the
 * globe set large and faint, one short statement) beside the form, framed and held to about 420 px so it reads as
 * one clear object. Below lg the identity collapses into a short band so the form comes first on phones and
 * tablets. The identity panel is complementary content: the page's h1 stays the form's.
 */
export function AuthFrame({ title, intro, eyebrow, children, footer, wide = false }: {
  title: string;
  intro?: ReactNode;
  /** Small tracked label above the title (e.g. "Inscription"). */
  eyebrow?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Wider column for longer forms (registration). */
  wide?: boolean;
}) {
  return (
    <div data-theme="signature" className="grid min-h-dvh bg-ivory text-ink lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)]">
      {/* Large screens: identity panel */}
      <aside aria-label="Présentation de KORAYA" className="k-dark relative hidden overflow-hidden bg-navy text-ivory lg:sticky lg:top-0 lg:block lg:h-dvh">
        <CapitalFlows labels={false} className="k-globe pointer-events-none absolute top-[58%] left-[18%] w-[56rem] -translate-y-1/2 opacity-45 select-none xl:w-[64rem]" />
        <div className="relative flex h-full flex-col px-12 py-12 xl:px-16 xl:py-14">
          <Link href="/" className="w-fit rounded-xs" aria-label="KORAYA, accueil"><KorayaLogo tone="dark" size={26} /></Link>
          <div className="mt-auto max-w-[26rem]">
            <p className="font-display text-[2.75rem] leading-[1.08] font-medium tracking-[-0.015em] text-ivory xl:text-[3.25rem]">
              Votre finance.
              <br />
              <span className="text-gold italic">Vos ambitions.</span>
            </p>
            <p className="mt-6 max-w-[22rem] text-[0.9375rem] leading-relaxed text-mist">
              Vos relevés, vos livres et vos dépenses, enfin d&apos;accord.
            </p>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Small screens: compact brand band, the form stays first */}
        <header className="k-dark relative overflow-hidden bg-navy px-6 pt-6 pb-7 text-ivory sm:px-10 lg:hidden">
          <CapitalFlows labels={false} className="pointer-events-none absolute -top-40 -right-36 w-[26rem] opacity-35 select-none sm:-top-32 sm:-right-20 sm:w-[30rem]" />
          <Link href="/" className="relative inline-block rounded-xs" aria-label="KORAYA, accueil"><KorayaLogo tone="dark" size={22} /></Link>
          <p className="relative mt-5 font-display text-2xl leading-tight font-medium sm:text-3xl">
            Votre finance. <span className="text-gold italic">Vos ambitions.</span>
          </p>
        </header>

        <main id="main" className="flex flex-1 flex-col justify-center px-4 py-8 sm:px-10 lg:px-14 lg:py-12">
          {/* The form, framed: one clear object, about 420 px wide (a little more for the longer registration form). */}
          <div className={`mx-auto w-full ${wide ? "max-w-[30rem]" : "max-w-[26.25rem]"} rounded-lg border border-line bg-surface px-6 py-8 sm:px-9 sm:py-10`}>
            {eyebrow ? <p className="k-eyebrow mb-3 text-gold-ink">{eyebrow}</p> : null}
            <h1 className="text-[2rem] leading-tight text-navy sm:text-[2.25rem]">{title}</h1>
            {intro ? <div className="mt-3 text-sm leading-relaxed text-muted">{intro}</div> : null}
            <div aria-hidden className="my-7 h-px bg-line" />
            {children}
            {footer ? <div className="mt-8 border-t border-line pt-6 text-sm text-muted">{footer}</div> : null}
          </div>
        </main>
      </div>
    </div>
  );
}

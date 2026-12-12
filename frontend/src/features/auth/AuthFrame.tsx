import Link from "next/link";
import type { ReactNode } from "react";
import { CapitalFlows } from "@/components/brand/CapitalFlows";
import { KorayaLogo } from "@/components/brand/KorayaLogo";

const BENEFITS = [
  "Une vision claire de vos finances.",
  "Des opérations conçues avec rigueur.",
  "Un écosystème pensé pour évoluer avec vous.",
];

/**
 * Frame for every authentication screen. Large screens: an editorial Midnight Navy panel (statement, three benefits,
 * the capital-flows illustration) beside the form on Warm Ivory. Below lg the panel collapses into a short navy band
 * so the form comes first on phones and tablets. The panel is complementary content: the page's h1 stays the form's.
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
      {/* Large screens: brand panel */}
      <aside aria-label="Présentation de KORAYA" className="k-dark relative hidden overflow-hidden bg-navy text-ivory lg:sticky lg:top-0 lg:block lg:h-dvh">
        <CapitalFlows className="pointer-events-none absolute top-[1%] -right-[26%] w-[min(86%,40rem)] select-none" />
        {/* Hairline frame: the panel reads as a printed page, not a banner. */}
        <div aria-hidden className="pointer-events-none absolute inset-6 rounded-xl border border-sand/10" />
        <div className="relative flex h-full flex-col gap-12 px-12 py-12 xl:px-16 xl:py-14 2xl:px-24 2xl:py-20">
          <Link href="/" className="w-fit rounded-xs" aria-label="KORAYA, accueil"><KorayaLogo tone="dark" size={26} /></Link>

          <div className="mt-auto max-w-[26rem] 2xl:max-w-[32rem]">
            <p className="k-eyebrow text-gold">African roots · Global financial standards</p>
            <p className="mt-6 font-display text-[2.75rem] leading-[1.08] font-medium tracking-[-0.015em] text-ivory xl:text-[3.25rem] 2xl:text-[4rem]">
              Votre finance.
              <br />
              <span className="text-gold italic">Vos ambitions.</span>
            </p>
            <p className="mt-6 max-w-[22rem] text-[0.9375rem] leading-relaxed text-mist 2xl:max-w-[26rem] 2xl:text-base">
              Une nouvelle manière de gérer, organiser et développer vos activités financières.
            </p>
            <ol className="mt-10 flex flex-col border-t border-sand/15">
              {BENEFITS.map((b, i) => (
                <li key={b} className="flex items-baseline gap-5 border-b border-sand/15 py-4 text-sm text-ivory/90">
                  <span aria-hidden className="font-display text-sm text-gold tabular italic">{String(i + 1).padStart(2, "0")}</span>
                  {b}
                </li>
              ))}
            </ol>
          </div>

          <p className="font-display text-base text-ivory/80 italic">Finance conçue pour vos ambitions.</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Small screens: compact brand band, the form stays first */}
        <header className="k-dark relative overflow-hidden bg-navy px-6 pt-6 pb-7 text-ivory sm:px-10 lg:hidden">
          <CapitalFlows labels={false} className="pointer-events-none absolute -top-16 -right-20 w-72 opacity-70 select-none sm:w-80" />
          <Link href="/" className="relative inline-block rounded-xs" aria-label="KORAYA, accueil"><KorayaLogo tone="dark" size={22} /></Link>
          <p className="relative mt-5 font-display text-2xl leading-tight font-medium sm:text-3xl">
            Votre finance. <span className="text-gold italic">Vos ambitions.</span>
          </p>
        </header>

        <main id="main" className="flex flex-1 flex-col px-5 py-8 sm:px-10 lg:px-14">
          <div className={`mx-auto flex w-full ${wide ? "max-w-[30rem]" : "max-w-[25rem]"} flex-1 flex-col justify-center lg:py-10`}>
            {eyebrow ? <p className="k-eyebrow mb-3 text-gold-ink">{eyebrow}</p> : null}
            <h1 className="text-[2rem] leading-tight text-navy sm:text-[2.25rem]">{title}</h1>
            {intro ? <div className="mt-3 text-sm leading-relaxed text-muted">{intro}</div> : null}
            <div aria-hidden className="k-signature my-7" />
            {children}
            {footer ? <div className="mt-8 border-t border-sand/70 pt-6 text-sm text-muted">{footer}</div> : null}
          </div>
        </main>
      </div>
    </div>
  );
}

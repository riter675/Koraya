import type { Metadata } from "next";
import { NOT_DONE } from "@/features/site/content";
import { EstimateBar } from "@/features/site/excerpts/PersonalExcerpts";
import { MarkList, PageIntro, WRAP } from "@/features/site/parts";
import { SiteHeader } from "@/features/site/SiteHeader";
import { cx } from "@/lib/cx";

const LEAD = "KORAYA dit d’où vient chaque montant, pour votre argent et pour celui de votre entreprise.";
export const metadata: Metadata = { title: "Transparence", description: LEAD };

const SECTION = "font-display text-[2rem] leading-tight tracking-[-0.02em] text-navy lg:text-[2.75rem]";

export default function TransparencyPage() {
  return (
    <>
      <SiteHeader current="/transparence" />
      <main id="main">
        <PageIntro title={<>Le doute<br />se voit.</>} lead={LEAD} />

        <section aria-labelledby="exemple" className={WRAP}>
          <div className="k-dark k-hero px-5 py-8 sm:px-10 sm:py-10 lg:px-14 lg:py-12">
            <h2 id="exemple" className="font-sans text-sm font-bold tracking-normal text-hero-accent">Solde estimé au 21 décembre</h2>
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
              <p className="k-figure text-[clamp(2.5rem,12.3vw,3.5rem)] leading-tight whitespace-nowrap sm:text-[clamp(4rem,6.7vw,6rem)]">248 350 FCFA</p>
              <p className="text-sm text-hero-muted sm:pb-4">Compte d’exemple, chiffres fictifs</p>
            </div>
            <EstimateBar className="mt-6 h-9 sm:h-12 lg:mt-8 lg:h-16" />
            <dl className="mt-6 grid grid-cols-2 gap-6 lg:mt-9 lg:grid-cols-[24.3%_1fr] lg:gap-0">
              <div className="flex flex-col-reverse justify-end"><dt className="text-sm text-hero-muted">déclarés par vous le 1er décembre</dt><dd className="text-xl font-bold tabular lg:text-3xl">59 500</dd></div>
              <div className="flex flex-col-reverse justify-end"><dt className="text-sm text-hero-muted">d’opérations enregistrées depuis</dt><dd className="text-xl font-bold tabular lg:text-3xl">+188 850</dd></div>
            </dl>
          </div>
        </section>

        <section aria-labelledby="marques" className={cx(WRAP, "pt-16 pb-12 sm:pt-24 lg:pt-28 lg:pb-20")}>
          <h2 id="marques" className={cx(SECTION, "mb-9 max-w-[22ch] sm:max-w-none lg:mb-13")}>Trois marques, une règle : le doute se voit.</h2>
          <MarkList />
        </section>

        <section id="limites" aria-labelledby="limites-titre" className={cx(WRAP, "grid scroll-mt-4 gap-8 pt-14 pb-20 lg:grid-cols-[1fr_2.05fr] lg:gap-18 lg:pt-22 lg:pb-28")}>
          <div>
            <h2 id="limites-titre" className={SECTION}>Ce que KORAYA ne fait pas</h2>
            <p className="mt-4 max-w-[26rem] leading-relaxed text-muted">Un outil de contrôle doit dire exactement ce qu’il montre. Ces limites sont des choix.</p>
          </div>
          <ul>
            {NOT_DONE.map((t) => <li key={t} className="border-t border-line py-6 font-display text-[1.375rem] leading-snug tracking-[-0.01em] text-navy lg:text-[1.875rem]">{t}</li>)}
          </ul>
        </section>
      </main>
    </>
  );
}

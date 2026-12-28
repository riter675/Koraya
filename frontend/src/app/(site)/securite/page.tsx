import type { Metadata } from "next";
import { CONTROLS } from "@/features/site/content";
import { ArrowLink, PageIntro, WRAP } from "@/features/site/parts";
import { SiteHeader } from "@/features/site/SiteHeader";
import { cx } from "@/lib/cx";

export const metadata: Metadata = { title: "Sécurité", description: "Sessions protégées, rôles séparés, journal d’audit en ajout seul : les contrôles intégrés à KORAYA." };

export default function SecurityPage() {
  return (
    <>
      <SiteHeader current="/securite" />
      <main id="main">
        <PageIntro title={<>Vos données,<br />sous contrôle.</>} />
        <section aria-labelledby="controles" className={cx(WRAP, "pt-2 pb-16 sm:pb-24 lg:pb-30")}>
          <h2 id="controles" className="font-display text-[2rem] leading-tight tracking-[-0.02em] text-navy lg:text-[2.75rem]">Des contrôles intégrés, pas ajoutés après coup</h2>
          <dl className="mt-8 grid gap-x-18 md:grid-cols-2 lg:mt-12">
            {CONTROLS.map((c) => (
              <div key={c.title} className="grid gap-x-6 gap-y-1 border-t border-line py-5 xl:grid-cols-[12rem_1fr]"><dt className="font-bold text-navy">{c.title}</dt><dd className="leading-relaxed text-muted">{c.text}</dd></div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="fonds" className="k-dark bg-hero text-on-hero">
          <div className={cx(WRAP, "py-14 sm:py-20 lg:py-22")}>
            <h2 id="fonds" className="max-w-[62.5rem] font-display text-[2rem] leading-tight tracking-[-0.02em] sm:text-[3rem] lg:text-[4rem] lg:leading-[1.12]">KORAYA n’exécute aucun paiement et ne détient aucun fonds.</h2>
            <ArrowLink href="/transparence#limites" className="mt-6 text-hero-accent">Ce que KORAYA ne fait pas</ArrowLink>
          </div>
        </section>
      </main>
    </>
  );
}

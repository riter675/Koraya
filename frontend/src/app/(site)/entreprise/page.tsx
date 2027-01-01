import type { Metadata } from "next";
import { SitePhoto } from "@/components/brand/SitePhoto";
import { BusinessReconciliation } from "@/features/site/excerpts/BusinessExcerpts";
import { ActionLink, ArrowLink, Note, PageIntro, WRAP } from "@/features/site/parts";
import { SiteHeader } from "@/features/site/SiteHeader";
import { cx } from "@/lib/cx";

const LEAD = "Vos relevés, vos livres et vos dépenses, enfin d’accord.";
export const metadata: Metadata = { title: "Entreprise", description: LEAD };

export default function BusinessPage() {
  return (
    <>
      <SiteHeader current="/entreprise" />
      <main id="main">
        <PageIntro title="Entreprise" lead={LEAD} />
        <SitePhoto name="takoradi-couturiere" priority sizes="(min-width: 640px) 100vw, 120vw" className="h-[clamp(18rem,77vw,28rem)] w-full object-[45%_40%] sm:h-[min(62vw,34rem)] lg:h-[min(44.5vw,46rem)] lg:object-[50%_32%]" />
        <section aria-labelledby="rapprochement" className="bg-ivory">
          <div className={cx(WRAP, "py-14 sm:py-20 lg:py-30")}>
            <h2 id="rapprochement" className="font-display text-[2.75rem] leading-[1.12] tracking-[-0.025em] text-navy lg:text-[4rem]">S’agit-il de la même opération ?</h2>
            <p className="mt-5 mb-6 text-lg font-medium text-navy lg:mt-8 lg:mb-9">Comparez la date, le montant et le bénéficiaire. Maintenez pour confirmer.</p>
            <BusinessReconciliation />
            <Note>Extrait d’interface simplifié, données fictives.</Note>
          </div>
        </section>
        <section aria-labelledby="controle" className="k-dark bg-hero text-on-hero"><div className={cx(WRAP, "py-14 sm:py-18 lg:py-20")}>
          <h2 id="controle" className="max-w-[62.5rem] font-display text-[2.75rem] leading-[1.12] tracking-[-0.025em] lg:text-[4rem]">Celui qui déclare une dépense n’est pas celui qui l’approuve.</h2>
          <p className="mt-7 text-lg text-hero-muted">Chaque décision porte un nom et reste au journal d’audit.</p>
          <div className="mt-6 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-7">
            <ActionLink href="/register" tone="mint">Créer un espace</ActionLink>
            <ArrowLink href="/fonctionnalites" className="text-hero-accent">Voir toutes les fonctionnalités</ArrowLink>
          </div>
        </div></section>
      </main>
    </>
  );
}

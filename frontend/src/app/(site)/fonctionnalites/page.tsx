import type { Metadata } from "next";
import { BusinessApproval, BusinessImport, BusinessReconciliation, BusinessReports } from "@/features/site/excerpts/BusinessExcerpts";
import { Note, PageIntro, WRAP } from "@/features/site/parts";
import { SiteHeader } from "@/features/site/SiteHeader";
import { cx } from "@/lib/cx";

export const metadata: Metadata = { title: "Fonctionnalités", description: "Importer, rapprocher, approuver, piloter : quatre étapes pour l’argent de l’entreprise." };

const STEPS = [
  { title: "Importer", text: "Relevés bancaires, mobile money et grand livre en CSV ou Excel. Doublons détectés, lignes invalides signalées une à une.", Excerpt: BusinessImport },
  { title: "Rapprocher", text: "Les correspondances exactes sont confirmées, les autres proposées. Une personne habilitée valide.", Excerpt: BusinessReconciliation },
  { title: "Approuver", text: "Dépenses approuvées par une autre personne, puis payées hors plateforme. Budgets par catégorie.", Excerpt: BusinessApproval },
  { title: "Piloter", text: "Flux importés, répartition par catégorie, taux de rapprochement. Exports CSV et Excel.", Excerpt: BusinessReports },
];

export default function FeaturesPage() {
  return (
    <>
      <SiteHeader current="/fonctionnalites" />
      <main id="main">
        <PageIntro title={<>De l’import<br />au rapport.</>} lead="Quatre étapes pour l’argent de l’entreprise." />
        {STEPS.map(({ title, text, Excerpt }, i) => (
          <section key={title} aria-labelledby={`etape-${i + 1}`} className={i % 2 ? "bg-ivory" : undefined}>
            <div className={cx(WRAP, "grid items-center gap-7 py-12 sm:gap-10 sm:py-18 lg:gap-18 lg:py-22", i % 2 ? "lg:grid-cols-[1.86fr_1fr]" : "lg:grid-cols-[1fr_2.2fr]")}>
              <div className={i % 2 ? "lg:order-last" : undefined}>
                <h2 id={`etape-${i + 1}`} className="font-display text-[2.75rem] leading-tight tracking-[-0.025em] text-navy lg:text-[4rem]">{title}</h2>
                <p className="mt-3 max-w-[36rem] text-lg leading-relaxed font-medium text-navy lg:mt-4">{text}</p>
              </div>
              <Excerpt />
            </div>
          </section>
        ))}
        <div className={cx(WRAP, "pt-2")}><Note>Extraits d’interface simplifiés, données fictives.</Note></div>
      </main>
    </>
  );
}

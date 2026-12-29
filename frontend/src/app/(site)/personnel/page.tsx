import type { Metadata } from "next";
import { SitePhoto } from "@/components/brand/SitePhoto";
import { PersonalAccounts, PersonalAnalysis, PersonalHistory } from "@/features/site/excerpts/PersonalExcerpts";
import { PERSONAL_OPEN } from "@/features/site/content";
import { ActionLink, ArrowLink, Note, PageIntro, SoonTag, WRAP } from "@/features/site/parts";
import { SiteHeader } from "@/features/site/SiteHeader";
import { cx } from "@/lib/cx";

const LEAD = "Espèces, mobile money, banque : notez ce qui entre et ce qui sort, voyez ce que vous avez gardé.";
export const metadata: Metadata = { title: "Personnel", description: LEAD };

const SCREENS = [
  { title: "Comptes", text: "Banque, mobile money et espèces, chacun avec son solde estimé.", Excerpt: PersonalAccounts },
  { title: "Historique", text: "Chaque opération, avec sa date et son origine.", Excerpt: PersonalHistory },
  { title: "Analyse", text: "Ce qui est entré, sorti et gardé dans le mois.", Excerpt: PersonalAnalysis },
];

export default function PersonalPage() {
  return (
    <>
      <SiteHeader current="/personnel" />
      <main id="main">
        <PageIntro title="Personnel" lead={LEAD} tag={PERSONAL_OPEN ? null : <SoonTag className="mt-5 sm:mt-7" />} />
        <SitePhoto name="abuja-telephone" priority sizes="100vw" className="h-[clamp(24rem,108vw,34rem)] w-full object-[50%_32%] sm:h-[min(75vw,40rem)] sm:object-[50%_22%] lg:h-[min(50vw,52rem)] lg:object-[50%_37%]" />
        <section aria-label="Les écrans de Personnel" className={cx(WRAP, "py-16 sm:py-24 lg:py-30")}>
          <ul className="grid gap-x-8 gap-y-14 md:grid-cols-2 lg:grid-cols-3 lg:gap-x-15">
            {SCREENS.map(({ title, text, Excerpt }) => (
              <li key={title} className="md:row-span-2 md:grid md:grid-rows-subgrid md:gap-y-0 md:max-lg:last:col-span-2 md:max-lg:last:row-span-1 md:max-lg:last:grid-cols-2 md:max-lg:last:grid-rows-none md:max-lg:last:items-center md:max-lg:last:gap-x-8">
                <Excerpt />
                <div>
                <h2 className="mt-5 font-display text-[1.75rem] leading-tight tracking-[-0.02em] text-navy">{title}</h2>
                <p className="mt-2 leading-relaxed text-muted">{text}</p>
                </div>
              </li>
            ))}
          </ul>
          <Note>Extraits d’interface simplifiés, données fictives.</Note>
        </section>
        <section aria-labelledby="separation" className="bg-hero-accent text-navy">
          <div className={cx(WRAP, "py-14 sm:py-20 lg:py-28")}>
            <h2 id="separation" className="max-w-[20ch] font-display text-[2rem] leading-tight tracking-[-0.02em] sm:max-w-[68.75rem] sm:text-[3rem] lg:text-[4rem] lg:leading-[1.12]">Un espace que personne d’autre ne voit. Rien n’y est partagé avec votre entreprise.</h2>
            {PERSONAL_OPEN ? <ActionLink href="/register" className="mt-7">Créer un compte</ActionLink> : (
              <>
                <p className="mt-6 max-w-[40rem] text-lg leading-snug font-medium">Personnel n’est pas encore ouvert. Entreprise l’est déjà.</p>
                <ArrowLink href="/entreprise" className="mt-2">Découvrir Entreprise</ArrowLink>
              </>
            )}
          </div>
        </section>
      </main>
    </>
  );
}

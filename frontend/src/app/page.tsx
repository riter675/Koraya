import { ArrowRight, Code2, FileCheck2, PiggyBank, ScrollText, ShieldCheck, Tags, UserCog, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CapitalFlows } from "@/components/brand/CapitalFlows";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";

export const metadata: Metadata = {
  title: { absolute: "KORAYA · Finance. Connected. Controlled." },
  description: "Importez vos relevés bancaires et mobile money, rapprochez-les de vos livres, faites approuver vos dépenses et gardez la trace de chaque décision.",
};

/**
 * One synthetic transaction followed through KORAYA, step by step. Every state shown here exists in the product:
 * import with duplicate check, proposed match with a discrepancy, validation by an authorised person (four eyes on a
 * manual match with a discrepancy), then reporting and export. Nothing suggests a payment is executed.
 */
const JOURNEY = [
  {
    n: "1", title: "Importer", status: "Importée", tone: "text-info bg-info-soft",
    text: "La ligne arrive avec le relevé de votre opérateur mobile money, en CSV ou Excel. KORAYA vérifie qu'elle n'a pas déjà été importée.",
    detail: [["Relevé", "Mobile money"], ["Libellé", "Paiement Fournitures Beta"], ["Montant", "−48 500 F CFA"]],
  },
  {
    n: "2", title: "Rapprocher", status: "Écart de 500 F CFA", tone: "text-warning bg-warning-soft",
    text: "KORAYA cherche l'écriture correspondante dans vos livres et vous propose la facture F-207. L'écart est signalé au lieu d'être ignoré.",
    detail: [["Livres", "Facture F-207 Beta"], ["Montant", "−48 000 F CFA"], ["Écart", "500 F CFA"]],
  },
  {
    n: "3", title: "Valider", status: "Validée", tone: "text-success bg-success-soft",
    text: "Une personne habilitée examine l'écart et confirme la correspondance. Quand un écart est accepté à la main, c'est une autre personne que l'auteur qui valide.",
    detail: [["Décision", "Correspondance confirmée"], ["Par", "Responsable financier"], ["Trace", "Journal d'audit"]],
  },
  {
    n: "4", title: "Piloter", status: "Dans vos rapports", tone: "text-forest bg-forest-soft",
    text: "L'opération compte désormais dans vos flux du mois, vos dépenses par catégorie et votre taux de rapprochement, prêts à exporter pour votre comptable.",
    detail: [["Flux du mois", "Sorties mises à jour"], ["Catégorie", "Fournitures"], ["Export", "CSV ou Excel"]],
  },
] as const;

/** What a team uses day to day, beyond the journey above (no repetition of import / reconcile / report). */
const FEATURES = [
  { Icon: FileCheck2, title: "Dépenses et justificatifs", text: "Une dépense se déclare avec sa photo ou son PDF, puis une autre personne l'approuve. Le paiement se fait hors de KORAYA, qui en garde la trace." },
  { Icon: PiggyBank, title: "Budgets et alertes", text: "Un plafond par catégorie et par période. KORAYA prévient avant le dépassement et demande une justification s'il a lieu." },
  { Icon: Users, title: "Équipe et rôles", text: "Sept rôles, du propriétaire au lecteur : chacun voit et fait ce que son travail demande, rien de plus." },
  { Icon: Tags, title: "Catégories et commentaires", text: "Classez, référencez et commentez chaque transaction importée, sans jamais toucher à son montant d'origine." },
  { Icon: ScrollText, title: "Rapports et exports", text: "Flux, dépenses et revenus par catégorie, taux de rapprochement. Exports CSV et Excel, une devise à la fois." },
  { Icon: Code2, title: "Intégrations", text: "Une API et des notifications automatiques pour relier KORAYA à vos outils, avec des accès aux droits limités." },
] as const;

/** Security told as benefits. The technical detail behind each one lives on /securite. */
const TRUST = [
  { Icon: ShieldCheck, title: "Un accès protégé", text: "Sessions sécurisées, double authentification proposée à chacun et exigible par l'organisation, déconnexion après une heure d'inactivité." },
  { Icon: UserCog, title: "Des responsabilités claires", text: "Chaque membre a les droits de son rôle. Une dépense n'est jamais approuvée par la personne qui l'a déclarée." },
  { Icon: ScrollText, title: "Des décisions traçables", text: "Les opérations importantes sont enregistrées dans un journal que l'application ne peut ni modifier ni effacer." },
  { Icon: FileCheck2, title: "Vos données restent les vôtres", text: "Téléchargez toutes vos données personnelles et fermez votre compte vous-même, à tout moment." },
] as const;

/** Illustrative reconciliation schematic. Fictional figures, labelled as such. */
function LedgerSchematic() {
  const rows = [
    { s: "VIR-0001 Alpha", a: "+1 250 000", b: "F-101 Alpha", state: "Confirmé", tone: "text-[#6fd3a0]" },
    { s: "PRL-0002 Loyer", a: "−350 000", b: "Loyer déc.", state: "Confirmé", tone: "text-[#6fd3a0]" },
    { s: "MM-0003 Beta", a: "−48 500", b: "−48 000", state: "À valider", tone: "text-gold" },
    { s: "FRS-0004 Frais", a: "−2 500", b: "Aucune pièce", state: "Exception", tone: "text-[#f3b46a]" },
  ];
  return (
    <figure className="relative overflow-hidden rounded-lg border border-white/15 bg-deep">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] border-b border-white/15 font-mono text-[11px] tracking-wide text-gold uppercase sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <span className="px-4 py-2.5">Relevé importé</span>
        <span className="border-l border-white/15 px-3 py-2.5 sm:border-x">F CFA</span>
        <span className="hidden px-4 py-2.5 sm:block">Livres</span>
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.s} className="grid grid-cols-[minmax(0,1fr)_auto] border-b border-white/10 text-sm last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            <span className="truncate px-4 pt-3 pb-1 text-white/90 sm:py-3">{r.s}</span>
            <span className="border-l border-white/10 px-3 pt-3 pb-1 text-right font-mono text-white tabular-nums sm:border-x sm:py-3">{r.a}</span>
            <span className="col-span-2 flex items-center justify-between gap-2 px-4 pt-1 pb-3 sm:col-span-1 sm:py-3">
              <span className="truncate text-white/70">{r.b}</span>
              <span className={`shrink-0 font-mono text-[11px] uppercase ${r.tone}`}>{r.state}</span>
            </span>
          </li>
        ))}
      </ul>
      <figcaption className="border-t border-white/15 px-4 py-2 font-mono text-[11px] text-sand">Exemple illustratif, données fictives</figcaption>
    </figure>
  );
}

function SectionHead({ id, eyebrow, title, intro }: { id: string; eyebrow: string; title: string; intro?: string }) {
  return (
    <div className="max-w-2xl">
      <p className="k-eyebrow text-gold-ink">{eyebrow}</p>
      <h2 id={id} className="mt-3 font-display text-3xl leading-tight font-medium tracking-tight text-navy sm:text-[2.25rem]">{title}</h2>
      {intro ? <p className="mt-4 leading-relaxed text-muted">{intro}</p> : null}
    </div>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const closed = (await searchParams).account === "closed";
  // The public page always shows the brand as designed, whatever theme the visitor picked in the workspace.
  return (
    <div data-theme="signature" className="bg-canvas text-ink">
      <SiteHeader />

      <main id="main">
        {closed ? (
          <p role="status" className="bg-canvas px-6 py-3 text-center text-sm text-navy">Votre compte a été fermé et vos sessions ont été terminées. Merci d&apos;avoir utilisé KORAYA.</p>
        ) : null}

        <section className="k-dark relative overflow-hidden bg-navy text-white">
          {/* The globe: KORAYA's signature. Large, faint, set behind the right half so the statement stays clear. */}
          <CapitalFlows labels={false} className="k-globe pointer-events-none absolute top-1/2 left-[28%] w-[52rem] -translate-y-1/2 opacity-40 select-none sm:left-[36%] lg:left-[42%] lg:w-[72rem]" />
          <div className="relative mx-auto grid max-w-6xl gap-12 px-6 pt-16 pb-20 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:pt-24 lg:pb-28">
            <div>
              <p className="k-eyebrow mb-6 text-gold">African roots · Global financial standards</p>
              <h1 className="font-display text-4xl leading-[1.08] font-medium tracking-[-0.015em] sm:text-[3.5rem]">
                Vos relevés, vos livres et vos dépenses, enfin d&apos;accord.
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-sand">
                KORAYA rapproche ce que disent votre banque et vos opérateurs mobile money de ce que disent vos livres, fait approuver chaque dépense par une seconde personne et garde la trace de chaque décision.
              </p>
              <div className="mt-10 flex flex-wrap items-center gap-4">
                <Link href="/register" className="inline-flex h-12 items-center gap-2 rounded-sm bg-ivory px-6 font-semibold text-navy hover:bg-white">
                  Créer un espace <ArrowRight aria-hidden className="size-4" />
                </Link>
                <Link href="/login" className="inline-flex h-12 items-center px-2 font-medium text-white underline-offset-4 hover:underline">J&apos;ai déjà un compte</Link>
              </div>
            </div>
            <LedgerSchematic />
          </div>
        </section>

        {/* The journey: one transaction, four steps. A vertical ledger on phones, a ruled progression on wide screens. */}
        <section id="parcours" aria-labelledby="parcours-title" className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
          <SectionHead id="parcours-title" eyebrow="Le parcours d'une transaction" title="Une ligne de relevé, de l'import à vos rapports."
            intro="Suivez un paiement mobile money de 48 500 F CFA à travers KORAYA. Chaque étape laisse une trace ; aucune ne déplace d'argent." />
          <ol className="relative mt-14 grid gap-0 lg:grid-cols-4 lg:gap-8">
            {JOURNEY.map((s, i) => (
              <li key={s.n} className="relative grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-4 pb-10 last:pb-0 lg:grid-cols-1 lg:pb-0">
                {/* The thread: vertical between steps on phones, horizontal on wide screens. */}
                {i < JOURNEY.length - 1 ? (
                  <span aria-hidden className="absolute top-9 bottom-0 left-[1.0625rem] w-px bg-line lg:top-[1.0625rem] lg:right-[-2rem] lg:bottom-auto lg:left-9 lg:h-px lg:w-auto" />
                ) : null}
                <span aria-hidden className="relative z-10 flex size-9 items-center justify-center rounded-full border border-ink/80 bg-canvas font-display text-lg text-navy">{s.n}</span>
                <div className="min-w-0 lg:mt-5">
                  <h3 className="text-lg font-semibold text-navy">{s.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink">{s.text}</p>
                  <div className="mt-4 rounded-md border border-line bg-surface">
                    <p className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5 text-xs">
                      <span className="font-mono text-muted">MM-0003</span>
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${s.tone}`}>{s.status}</span>
                    </p>
                    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 px-4 py-3 text-xs">
                      {s.detail.map(([k, v]) => (
                        <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="text-right font-medium text-navy tabular">{v}</dd></div>
                      ))}
                    </dl>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-10 text-xs text-muted">Transaction, facture et montants fictifs, pour l&apos;exemple.</p>
        </section>

        <section aria-labelledby="usage-title" className="border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
            <SectionHead id="usage-title" eyebrow="Au quotidien" title="Tout ce qu'il faut pour tenir les comptes à plusieurs." />
            <ul className="mt-12 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f) => (
                <li key={f.title} className="flex gap-4 bg-surface p-5 sm:flex-col sm:gap-3 sm:p-6">
                  <f.Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-forest sm:mt-0" />
                  <div>
                    <h3 className="font-semibold text-navy">{f.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink">{f.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Where KORAYA comes from, without fencing it in: the local realities it handles, said plainly. */}
        <section aria-labelledby="origines-title" className="k-dark relative overflow-hidden bg-deep text-white">
          <div className="relative mx-auto grid max-w-6xl gap-10 px-6 py-20 lg:grid-cols-[1fr_1.3fr] lg:items-start lg:py-24">
            <div>
              <p className="k-eyebrow text-gold">Nos origines</p>
              <h2 id="origines-title" className="mt-3 font-display text-3xl leading-tight font-medium tracking-tight sm:text-[2.25rem]">Né en Afrique de l&apos;Ouest, fait pour la façon dont vous travaillez vraiment.</h2>
              <p className="mt-4 leading-relaxed text-sand">KORAYA part des réalités que connaissent les entreprises d&apos;ici, et elles se retrouvent partout où l&apos;argent circule par plusieurs canaux.</p>
            </div>
            <ul className="grid gap-px overflow-hidden rounded-lg border border-white/15 bg-white/15 sm:grid-cols-3 lg:grid-cols-1">
              <li className="bg-deep p-5"><h3 className="font-semibold">Le franc CFA tel qu&apos;il se compte</h3><p className="mt-1.5 text-sm leading-relaxed text-sand">Sans centimes, avec des montants qui s&apos;affichent comme sur vos factures.</p></li>
              <li className="bg-deep p-5"><h3 className="font-semibold">Le mobile money à côté de la banque</h3><p className="mt-1.5 text-sm leading-relaxed text-sand">Les relevés de vos opérateurs s&apos;importent et se rapprochent comme vos relevés bancaires.</p></li>
              <li className="bg-deep p-5"><h3 className="font-semibold">Plusieurs devises, jamais mélangées</h3><p className="mt-1.5 text-sm leading-relaxed text-sand">Chaque devise garde ses propres totaux : aucun montant n&apos;est converti ni additionné à une autre.</p></li>
            </ul>
          </div>
        </section>

        <section id="securite" aria-labelledby="securite-title" className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
          <SectionHead id="securite-title" eyebrow="Sécurité et confiance" title="Des contrôles intégrés, pas ajoutés après coup." />
          <ul className="mt-12 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
            {TRUST.map((t) => (
              <li key={t.title} className="flex gap-4 bg-surface p-6">
                <t.Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-navy" />
                <div>
                  <h3 className="font-semibold text-navy">{t.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink">{t.text}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm">
            <Link href="/securite" className="inline-flex items-center gap-1.5 font-medium text-forest underline underline-offset-4 hover:text-forest-hover">
              Détails techniques pour votre équipe informatique <ArrowRight aria-hidden className="size-4" />
            </Link>
          </p>

          {/* Operating perimeter: stated plainly, visible, but not the headline. */}
          <div className="mt-16 border-t border-line pt-8">
            <h3 className="k-eyebrow text-muted">Ce que KORAYA fait, et ne fait pas</h3>
            <ul className="mt-4 grid gap-x-10 gap-y-3 text-sm leading-relaxed text-ink md:grid-cols-3">
              <li><strong className="font-semibold text-navy">Vos fonds restent dans votre banque.</strong> KORAYA n&apos;exécute aucun paiement et ne détient aucun fonds.</li>
              <li><strong className="font-semibold text-navy">Vous importez vos relevés.</strong> KORAYA ne se connecte pas directement à votre banque.</li>
              <li><strong className="font-semibold text-navy">Des flux, pas un solde certifié.</strong> Les totaux affichés sont ceux des relevés importés, nommés comme tels.</li>
            </ul>
          </div>
        </section>

        <section aria-labelledby="cta-title" className="k-dark bg-navy text-white">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-6 py-16 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 id="cta-title" className="font-display text-2xl font-medium tracking-tight sm:text-3xl">Commencez avec un premier relevé.</h2>
              <p className="mt-2 max-w-xl text-sand">Créez votre espace, invitez votre équipe, importez un relevé, puis lancez votre premier rapprochement.</p>
            </div>
            <Link href="/register" className="inline-flex h-12 shrink-0 items-center gap-2 rounded-sm bg-ivory px-6 font-semibold text-navy hover:bg-white">
              Créer un espace <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

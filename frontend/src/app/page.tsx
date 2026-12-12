import { ArrowRight, BookOpenCheck, FileUp, KeyRound, LineChart, Lock, Receipt, ScrollText, ShieldCheck, Users, Webhook } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CapitalFlows } from "@/components/brand/CapitalFlows";
import { KorayaLogo } from "@/components/brand/KorayaLogo";

export const metadata: Metadata = {
  title: { absolute: "KORAYA · Finance. Connected. Controlled." },
  description: "Importez vos relevés bancaires et mobile money, rapprochez-les de vos livres, faites approuver vos dépenses et gardez la trace de chaque décision.",
};

const MODULES = [
  { n: "01", Icon: FileUp, title: "Importer", text: "Relevés bancaires, mobile money et grand livre en CSV ou Excel. Colonnes associées une fois, doublons détectés, lignes invalides signalées une à une." },
  { n: "02", Icon: BookOpenCheck, title: "Rapprocher", text: "Le moteur confirme seul les correspondances exactes et propose les autres. Une personne habilitée valide ; chaque écart devient une exception à traiter." },
  { n: "03", Icon: Receipt, title: "Approuver", text: "Dépenses déclarées, approuvées par une autre personne, puis payées hors plateforme. Budgets par catégorie, avec alerte et justification en cas de dépassement." },
  { n: "04", Icon: LineChart, title: "Piloter", text: "Flux importés, dépenses et revenus par catégorie, taux de rapprochement. Chaque devise à part, exports CSV et Excel." },
];

const CONTROLS = [
  { Icon: Lock, title: "Sessions protégées", text: "Jetons conservés côté serveur, cookies HttpOnly, protection CSRF. Double authentification par application (TOTP)." },
  { Icon: Users, title: "Rôles et séparation des tâches", text: "Sept rôles, de Propriétaire à Lecteur. Une dépense ou un rapprochement avec écart ne peut pas être validé par son auteur." },
  { Icon: ScrollText, title: "Journal d'audit", text: "Chaque action est enregistrée en ajout seul : l'application ne peut ni modifier ni effacer un événement." },
  { Icon: KeyRound, title: "Clés d'API limitées", text: "Permissions choisies une à une, jamais plus que celles de leur créateur, révocables à tout moment." },
  { Icon: Webhook, title: "Webhooks signés", text: "Envois HTTPS signés, adresses internes refusées, nouvelles tentatives puis désactivation automatique." },
  { Icon: ShieldCheck, title: "Vos données vous appartiennent", text: "Export complet de vos données personnelles et fermeture de compte en libre-service." },
];

const NOT_DONE = [
  "N'exécute aucun paiement et ne détient aucun fonds.",
  "Ne se connecte pas à votre banque : vous importez vos relevés.",
  "N'affiche jamais un « solde » : des flux importés, nommés comme tels.",
  "Ne convertit ni n'additionne des montants de devises différentes.",
];

/** Illustrative reconciliation schematic. Fictional figures, labelled as such. */
function LedgerSchematic() {
  const rows = [
    { s: "VIR-0001 Alpha", a: "+1 250 000", b: "F-101 Alpha", state: "Confirmé", tone: "text-[#6fd3a0]" },
    { s: "PRL-0002 Loyer", a: "−350 000", b: "Loyer déc.", state: "Confirmé", tone: "text-[#6fd3a0]" },
    { s: "MM-0003 Beta", a: "−48 500", b: "−48 000", state: "À valider", tone: "text-gold" },
    { s: "FRS-0004 Frais", a: "−2 500", b: "Aucune pièce", state: "Exception", tone: "text-[#f3b46a]" },
  ];
  return (
    <figure className="relative overflow-hidden rounded-xl border border-white/15 bg-deep/60 backdrop-blur-[1px]">
      <div className="grid grid-cols-[1fr_auto_1fr] border-b border-white/15 font-mono text-[11px] tracking-wide text-gold uppercase">
        <span className="px-4 py-2.5">Relevé importé</span>
        <span className="border-x border-white/15 px-3 py-2.5">F CFA</span>
        <span className="px-4 py-2.5">Livres</span>
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.s} className="grid grid-cols-[1fr_auto_1fr] border-b border-white/10 text-sm last:border-b-0">
            <span className="truncate px-4 py-3 text-white/90">{r.s}</span>
            <span className="border-x border-white/10 px-3 py-3 text-right font-mono text-white tabular-nums">{r.a}</span>
            <span className="flex items-center justify-between gap-2 px-4 py-3">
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

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const closed = (await searchParams).account === "closed";
  // The public page always shows the brand as designed, whatever theme the visitor picked in the workspace.
  return (
    <div data-theme="signature" className="bg-canvas text-ink">
      <header className="k-dark bg-navy">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-5">
          <Link href="/" aria-label="KORAYA, accueil"><KorayaLogo tone="dark" size={26} /></Link>
          <nav aria-label="Site" className="flex items-center gap-1 text-sm sm:gap-4">
            <a href="#produit" className="hidden px-2 py-1 text-sand hover:text-white sm:inline">Produit</a>
            <a href="#securite" className="hidden px-2 py-1 text-sand hover:text-white sm:inline">Sécurité</a>
            <Link href="/login" className="px-2 py-1 font-medium text-white hover:text-gold">Se connecter</Link>
            <Link href="/register" className="rounded-sm bg-ivory px-3.5 py-2 font-semibold text-navy hover:bg-white">Créer un compte</Link>
          </nav>
        </div>
      </header>

      <main id="main">
        {closed ? (
          <p role="status" className="bg-canvas px-6 py-3 text-center text-sm text-navy">Votre compte a été fermé et vos sessions ont été terminées. Merci d&apos;avoir utilisé KORAYA.</p>
        ) : null}

        <section className="k-dark relative overflow-hidden bg-navy text-white">
          {/* Brand illustration, cropped and faint: capital flows behind the statement. */}
          <CapitalFlows labels={false} className="pointer-events-none absolute -bottom-[38%] -left-[12%] w-[46rem] opacity-60 select-none" />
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
                <Link href="/register" className="inline-flex h-12 items-center gap-2 rounded-sm bg-ivory px-6 font-semibold text-navy shadow-[inset_0_-2px_0_var(--color-gold)] hover:bg-white">
                  Créer un espace <ArrowRight aria-hidden className="size-4" />
                </Link>
                <Link href="/login" className="inline-flex h-12 items-center px-2 font-medium text-white underline-offset-4 hover:underline">J&apos;ai déjà un compte</Link>
              </div>
            </div>
            <LedgerSchematic />
          </div>
        </section>

        <section id="produit" aria-labelledby="produit-title" className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
          <div className="k-signature mb-6 max-w-xs" aria-hidden />
          <h2 id="produit-title" className="max-w-2xl font-display text-3xl font-semibold tracking-tight text-navy">Quatre étapes, un seul enchaînement vérifiable.</h2>
          <ol className="mt-12 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
            {MODULES.map((m) => (
              <li key={m.n} className="flex flex-col gap-4 bg-surface p-6">
                <span className="flex items-center justify-between">
                  <m.Icon aria-hidden className="size-5 text-forest" />
                  <span className="font-mono text-xs text-muted">{m.n}</span>
                </span>
                <h3 className="text-lg font-bold text-navy">{m.title}</h3>
                <p className="text-sm leading-relaxed text-ink">{m.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="limites-title" className="border-y border-line bg-canvas">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 lg:grid-cols-[1fr_1.4fr]">
            <div>
              <p className="k-eyebrow text-gold-ink">Périmètre</p>
              <h2 id="limites-title" className="mt-3 font-display text-2xl font-semibold tracking-tight text-navy">Ce que KORAYA ne fait pas, volontairement.</h2>
              <p className="mt-4 text-sm leading-relaxed text-ink">Un outil de contrôle doit dire exactement ce qu&apos;il montre. Ces limites sont des choix de conception.</p>
            </div>
            <ul className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
              {NOT_DONE.map((t) => <li key={t} className="bg-surface p-5 text-sm leading-relaxed text-navy">{t}</li>)}
            </ul>
          </div>
        </section>

        <section id="securite" aria-labelledby="securite-title" className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
          <div className="k-signature mb-6 max-w-xs" aria-hidden />
          <h2 id="securite-title" className="max-w-2xl font-display text-3xl font-semibold tracking-tight text-navy">Des contrôles intégrés, pas ajoutés après coup.</h2>
          <ul className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {CONTROLS.map((c) => (
              <li key={c.title} className="border-l-2 border-sand pl-5">
                <c.Icon aria-hidden className="mb-3 size-5 text-navy" />
                <h3 className="font-bold text-navy">{c.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink">{c.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="cta-title" className="k-dark bg-deep text-white">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-6 py-16 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 id="cta-title" className="font-display text-2xl font-semibold tracking-tight">Pensé pour les entreprises d&apos;Afrique de l&apos;Ouest.</h2>
              <p className="mt-2 max-w-xl text-sand">Franc CFA sans décimales, mobile money et plusieurs devises tenues séparément.</p>
            </div>
            <Link href="/register" className="inline-flex h-12 items-center gap-2 rounded-sm bg-ivory px-6 font-semibold text-navy hover:bg-white">
              Créer un espace <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="k-dark bg-navy text-sand">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <KorayaLogo tone="dark" size={22} />
            <p className="mt-3 font-display text-sm italic">Finance conçue pour vos ambitions.</p>
          </div>
          <p className="text-xs">© {new Date().getUTCFullYear()} KORAYA</p>
        </div>
      </footer>
    </div>
  );
}

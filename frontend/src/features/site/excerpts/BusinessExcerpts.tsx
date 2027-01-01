import type { ReactNode } from "react";
import { ModularCubeMark } from "@/components/brand/ModularCubeMark";
import { cx } from "@/lib/cx";

/**
 * Simplified excerpts of Entreprise, for one fictional company whose amounts agree between screens: 6 800 000 in - 4 350 000
 * out = 2 450 000 net, 42 operations, 8 left to reconcile. Container queries give each excerpt the application's side
 * menu when its frame is wide and its top bar when it is narrow. Illustrations: hidden from assistive technologies,
 * described by the text beside them.
 */
const MENU = [
  ["Pilotage", ["Vue d’ensemble", "Comptes", "Imports", "Opérations", "Dépenses"]],
  ["Gestion", ["Fournisseurs", "Budgets", "Rapprochements"]],
  ["Organisation", ["Rapports", "Gouvernance", "Organisation", "Développeurs", "Aide"]],
] as const;

const Brand = () => (
  <span className="flex items-center gap-[0.7em]"><ModularCubeMark theme="color" size={22} /><span className="leading-tight font-bold text-shell-ink">KORAYA<span className="block text-[0.75em] tracking-wide text-link">BUSINESS</span></span></span>
);

function Frame({ current, children }: { current: string; children: ReactNode }) {
  return (
    <div aria-hidden className="@container w-full">
      <div className="overflow-hidden rounded-xl border border-line bg-canvas text-[0.75rem] leading-normal text-ink select-none @2xl:flex @2xl:text-[0.6875rem] @5xl:text-[0.8125rem]">
        <div className="flex items-center justify-between bg-shell px-[1.3em] py-[1em] text-shell-ink @2xl:hidden"><Brand /><span className="text-right font-bold">Atelier Nunya<span className="block text-[0.85em] font-normal text-shell-muted">Lomé, Togo</span></span></div>
        <div className="hidden w-[13.5em] shrink-0 bg-shell px-[1.1em] py-[1.5em] text-shell-ink @2xl:block">
          <Brand />
          <p className="mt-[1em] font-display text-[1.35em]">Atelier Nunya</p><p className="text-[0.85em] text-shell-muted">Lomé, Togo</p>
          {MENU.map(([group, items]) => (
            <div key={group} className="mt-[1.1em]"><p className="mb-[0.3em] text-[0.8em] tracking-wider text-shell-muted uppercase">{group}</p>
              {items.map((i) => <p key={i} className={cx("rounded-[0.6em] px-[0.8em] py-[0.42em]", i === current && "bg-shell-active font-bold text-shell-active-ink")}>{i}</p>)}
            </div>
          ))}
        </div>
        <div className="min-w-0 flex-1 px-[1.3em] py-[1.3em] @2xl:px-[1.9em] @2xl:py-[1.6em]">{children}</div>
      </div>
    </div>
  );
}

function Title({ children, detail, period }: { children: ReactNode; detail: string; period?: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div><p className="font-display text-[1.9em] leading-tight tracking-[-0.02em] text-navy @2xl:text-[2.2em]">{children}</p><p className="mt-[0.3em] text-muted">{detail}</p></div>
      {period ? <span className="hidden shrink-0 bg-ivory px-[1em] py-[0.7em] font-bold text-navy @2xl:block">{period}</span> : null}
    </div>
  );
}

const Line = ({ label, value, strong = true }: { label: string; value: ReactNode; strong?: boolean }) => (
  <div className="flex items-baseline justify-between gap-3 border-b border-line py-[0.75em]"><span className="shrink-0 text-muted">{label}</span><span className={cx("min-w-0 text-right text-navy tabular", strong && "font-bold")}>{value}</span></div>
);

const Imported = () => <span className="flex items-center gap-[0.5em] text-muted"><span className="size-[0.75em] bg-navy" />Importé</span>;

/** Flows of July to December, in millions of FCFA; the last point is the month under way. */
function FlowChart() {
  const line = (values: number[]) => values.map((v, i) => `${10 + i * 56},${80 - v * 10}`).join(" ");
  return (
    <div>
      <p className="flex flex-wrap items-center gap-x-[1.2em]"><span className="mr-auto font-display text-[1.35em] text-navy">Flux importés</span><span className="flex items-center gap-[0.4em]"><span className="size-[0.8em] bg-forest-hover" />Entrées</span><span className="flex items-center gap-[0.4em]"><span className="size-[0.8em] bg-chart-out" />Sorties</span><span className="text-muted">M FCFA</span></p>
      <svg viewBox="0 0 300 84" preserveAspectRatio="none" className="mt-[0.8em] h-[8em] w-full">
        {[0, 2, 4, 6, 8].map((v) => <line key={v} x1="0" x2="300" y1={80 - v * 10} y2={80 - v * 10} className="stroke-line" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        <polyline points={line([4.2, 5.8, 5.1, 6.5, 7.2, 6.8])} fill="none" className="stroke-forest-hover" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <polyline points={line([3.4, 3.6, 4.2, 4.8, 4.6, 4.35])} fill="none" className="stroke-chart-out" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <p className="flex justify-between text-[0.9em] text-muted">{["Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."].map((m) => <span key={m}>{m}</span>)}</p>
    </div>
  );
}

const Figure = ({ label, value }: { label: string; value: string }) => <span><span className="block text-muted">{label}</span><b className="text-[1.45em] whitespace-nowrap text-navy tabular">{value}</b></span>;

export function BusinessOverview() {
  const operations = [
    ["21 déc.", "Papeterie Lomé", "Fournitures", "Banque", "Rapprochée", "−185 000"],
    ["20 déc.", "Kékéli Distribution", "Ventes", "Banque", "Rapprochée", "+820 000"],
    ["19 déc.", "Transport du port", "Logistique", "Mobile money", "À rapprocher", "−72 500"],
  ];
  const budgets = [["Achats", "1 800 000 / 2 200 000", "81,8 %", "w-[81.8%]"], ["Personnel", "1 200 000 / 1 500 000", "80 %", "w-[80%]"], ["Logistique", "650 000 / 900 000", "72,2 %", "w-[72.2%]"]];
  return (
    <Frame current="Vue d’ensemble">
      <Title detail="Flux importés, ce n’est pas un solde bancaire" period="1 – 21 décembre 2026">Vue d’ensemble</Title>
      <div className="mt-[1.2em] items-end justify-between gap-5 border-line @2xl:flex @2xl:border-b @2xl:pb-[1.2em]">
        <div className="bg-hero px-[1.1em] py-[0.9em] text-on-hero @2xl:bg-transparent @2xl:p-0 @2xl:text-navy"><p>Flux net importé · FCFA</p><p className="k-figure text-[2.8em] leading-tight whitespace-nowrap">+2 450 000</p></div>
        <div className="mt-[1em] flex flex-1 justify-between gap-2 @2xl:mt-0 @2xl:max-w-[24em]"><Figure label="Entrées" value="6 800 000" /><Figure label="Sorties" value="4 350 000" /><Figure label="Opérations" value="42" /></div>
      </div>
      <div className="mt-[1.4em] grid gap-[1.4em] @2xl:grid-cols-[1.7fr_1fr]">
        <FlowChart />
        <div className="bg-ivory px-[1.1em] py-[1em]">
          <p className="font-display text-[1.35em] text-navy">Budgets à surveiller</p>
          {budgets.map(([name, detail, share, width]) => (
            <div key={name} className="mt-[0.8em]"><p className="flex justify-between gap-2"><span className="truncate"><b className="text-navy">{name}</b> <span className="text-muted tabular">{detail}</span></span><b className="whitespace-nowrap">{share}</b></p><div className="mt-[0.35em] h-[0.35em] bg-line"><div className={cx("h-full bg-chart-out", width)} /></div></div>
          ))}
        </div>
      </div>
      <p className="mt-[1.3em] font-display text-[1.35em] text-navy">Dernières opérations</p>
      {operations.map(([date, name, category, account, status, amount]) => (
        <div key={name} className="flex gap-[1em] border-b border-line py-[0.75em] last:border-0">
          <span className="w-[4em] shrink-0 text-muted">{date}</span><b className="min-w-0 flex-1 truncate text-navy">{name}</b>
          <span className="hidden w-[7em] @2xl:block">{category}</span><span className="hidden w-[8em] @2xl:block">{account}</span>
          <span className={cx("hidden w-[8em] @2xl:block", status === "À rapprocher" && "font-bold text-gold-ink")}>{status}</span>
          <b className="w-[6em] text-right whitespace-nowrap tabular">{amount}</b>
        </div>
      ))}
    </Frame>
  );
}

export function BusinessReconciliation() {
  const side = (title: string, label: string, account: string, ref: string, date: string, tone: string) => (
    <div className={cx("border border-line px-[1.2em] pt-[1em] pb-[0.6em]", tone)}>
      <p className="flex items-center justify-between gap-2"><span className="font-display text-[1.4em] text-navy">{title}</span><Imported /></p>
      <p className="k-figure mt-[0.1em] text-[2.2em] text-navy">−72 500 FCFA</p>
      <Line label="Libellé" value={label} /><Line label="Date" value="19 décembre 2026" /><Line label="Compte" value={account} /><Line label="Référence" value={ref} /><Line label="Importé le" value={date} />
    </div>
  );
  return (
    <Frame current="Rapprochements">
      <Title detail="19 décembre 2026 · Mobile money" period="1 – 21 décembre 2026">Vérifier le rapprochement</Title>
      <div className="mt-[1.2em] flex items-center justify-between gap-3 bg-ivory px-[1.2em] py-[1.1em]"><div><p className="font-display text-[1.4em] leading-tight text-navy">S’agit-il de la même opération ?</p><p className="mt-[0.4em] text-muted">Vérifiez la date, le compte, le montant et le bénéficiaire avant de confirmer.</p></div><span className="hidden shrink-0 bg-gold-soft px-[0.6em] py-[0.3em] text-gold-ink @2xl:block">À vérifier</span></div>
      <div className="mt-[1.1em] grid gap-[1.1em] @2xl:grid-cols-2">
        {side("Livre interne", "Transport du port", "Livre interne", "OP-2026-1219-04", "20 déc. 2026", "bg-surface")}
        {side("Relevé Mobile money", "PAIEMENT TRANSPORT DU PORT", "Mobile money", "MM-1912-7248", "21 déc. 2026", "bg-ivory")}
      </div>
      <p className="mt-[1.1em] flex justify-between border-b border-line py-[0.9em]"><b className="text-navy">Écart entre les deux montants</b><b className="text-[1.15em] text-success">0 FCFA</b></p>
      <div className="mt-[1.1em] flex items-center gap-[0.7em]"><span className="mr-auto hidden text-muted @2xl:block">Cette dépense ne sera comptée qu’une fois.</span><span className="rounded-second border border-navy px-[1.6em] py-[0.9em] font-bold text-navy">Annuler</span><span className="flex-1 rounded-action bg-forest px-[1.6em] py-[1em] text-center font-bold text-on-forest @2xl:flex-none">Maintenir pour rapprocher</span></div>
    </Frame>
  );
}

const Alert = ({ title, children }: { title: string; children: ReactNode }) => <div className="bg-gold-soft px-[1.2em] py-[1em] text-gold-ink"><b>{title}</b><p className="mt-[0.2em]">{children}</p></div>;

export function BusinessImport() {
  return (
    <Frame current="Imports">
      <Title detail="Banque · 21 décembre 2026">releve-banque-dec.csv</Title>
      <div className="mt-[1.3em]"><Alert title="24 opérations importées, 1 doublon ignoré, 1 ligne rejetée">Les 24 lignes valides sont enregistrées. Corrigez la ligne rejetée puis importez-la à nouveau.</Alert></div>
      <p className="mt-[1.4em] font-display text-[1.4em] text-navy">Lignes rejetées</p>
      <div className="mt-[0.7em] flex justify-between gap-3 bg-ivory px-[0.9em] py-[0.8em] text-muted"><span className="w-[5em]">Ligne</span><span className="flex-1">Motif</span><span className="hidden flex-1 @2xl:block">Contenu</span></div>
      <div className="flex justify-between gap-3 border-b border-line px-[0.9em] py-[0.9em]"><b className="w-[5em] text-navy">Ligne 18</b><span className="flex-1">Date illisible</span><span className="hidden flex-1 font-mono text-[0.9em] @2xl:block">32/12/2026;ABONNEMENT;-15000</span></div>
      <p className="mt-[1.4em] mb-[0.4em] font-display text-[1.4em] text-navy">Traitement</p>
      <Line label="Créé" value="21 déc. 2026, 11:02" /><Line label="Terminé" value="21 déc. 2026, 11:03" /><Line label="Tentatives de traitement" value="1" />
    </Frame>
  );
}

export function BusinessApproval() {
  const steps = [["Déclarée", "Afi Agbéko, 19 déc., 10:14", true], ["Soumise", "Afi Agbéko, 20 déc., 15:40", true], ["Approbation", "En attente d’une personne habilitée", false], ["Paiement enregistré", "Réglé en dehors de KORAYA", false]] as const;
  return (
    <Frame current="Dépenses">
      <Title detail="Dépense soumise par Afi Agbéko">Transport du port</Title>
      <div className="mt-[1.3em] grid gap-[1.8em] @2xl:grid-cols-[1.5fr_1fr]">
        <div>
          <Alert title="À approuver par une autre personne">La personne qui déclare une dépense ne peut pas l’approuver.</Alert>
          <div className="mt-[0.5em]"><Line label="Montant" value="72 500 FCFA" /><Line label="Date de la dépense" value="19 déc. 2026" /><Line label="Catégorie" value="Logistique" /><Line label="Budget Logistique" value="650 000 sur 900 000" /><Line label="Justificatif" value="1 fichier" /></div>
          <div className="mt-[1.3em] flex gap-[0.7em]"><span className="rounded-second border border-navy px-[1.6em] py-[0.9em] font-bold text-navy">Rejeter</span><span className="rounded-action bg-forest px-[2em] py-[1em] font-bold text-on-forest">Approuver</span></div>
        </div>
        <div className="hidden @2xl:block">
          <p className="font-display text-[1.4em] text-navy">Circuit d’approbation</p>
          {steps.map(([name, detail, done]) => <div key={name} className="flex gap-[0.9em] border-b border-line py-[0.9em]"><span className={cx("mt-[0.25em] size-[0.8em] shrink-0 rounded-full border-[1.5px] border-forest-hover", done && "bg-forest-hover")} /><span><b className="text-navy">{name}</b><span className="block text-muted">{detail}</span></span></div>)}
        </div>
      </div>
    </Frame>
  );
}

export function BusinessReports() {
  const accounts = [["Banque", "24", "5 120 000", "3 080 000", "+2 040 000"], ["Mobile money", "12", "1 380 000", "920 000", "+460 000"], ["Espèces", "6", "300 000", "350 000", "−50 000"]];
  const cell = "w-[7em] text-right whitespace-nowrap tabular";
  return (
    <Frame current="Rapports">
      <Title detail="Atelier Nunya · Flux importés" period="1 – 21 décembre 2026">Rapports</Title>
      <div className="mt-[1.2em] flex items-center justify-between gap-6 bg-hero px-[1.3em] py-[1.2em] text-on-hero">
        <div><p className="text-hero-accent">Flux net importé · 3 comptes</p><p className="k-figure text-[2.6em] leading-tight whitespace-nowrap">+2 450 000</p></div>
        <div className="hidden w-[18em] space-y-[0.5em] @2xl:block">{[["Opérations importées", "42"], ["Entrées", "+6 800 000"], ["Sorties", "−4 350 000"], ["À rapprocher", "8"]].map(([l, v]) => <p key={l} className="flex justify-between"><span>{l}</span><b className="tabular">{v}</b></p>)}</div>
      </div>
      <div className="mt-[1.4em]"><FlowChart /></div>
      <p className="mt-[1.4em] font-display text-[1.35em] text-navy">Flux par compte</p>
      <div className="mt-[0.5em] flex gap-[1em] bg-ivory px-[0.8em] py-[0.7em] text-muted"><span className="flex-1">Compte</span><span className="hidden w-[6em] text-right @2xl:block">Opérations</span><span className={cx(cell, "hidden @2xl:block")}>Entrées</span><span className={cx(cell, "hidden @2xl:block")}>Sorties</span><span className={cell}>Flux net</span></div>
      {accounts.map(([name, count, inflow, outflow, net]) => (
        <div key={name} className="flex gap-[1em] border-b border-line px-[0.8em] py-[0.75em] last:border-0"><b className="flex-1 text-navy">{name}</b><span className="hidden w-[6em] text-right @2xl:block">{count}</span><span className={cx(cell, "hidden @2xl:block")}>{inflow}</span><span className={cx(cell, "hidden @2xl:block")}>{outflow}</span><b className={cell}>{net}</b></div>
      ))}
    </Frame>
  );
}

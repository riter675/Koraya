import { BarChart3, ChevronDown, House, Plus, Search, User, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { KorayaLogo } from "@/components/brand/KorayaLogo";
import { cx } from "@/lib/cx";

/**
 * Simplified excerpts of Personnel, in the page's own type and colours. One fictional account runs through all of them, so
 * the amounts agree from one to the next: 59 500 declared + 188 850 recorded = 248 350; 285 000 in - 95 650 spent - 500 of
 * fees = 188 850 kept. They are illustrations: hidden from assistive technologies, described by the text beside them.
 * Sizes are in em, so an excerpt grows with its frame.
 */
type Tab = "Accueil" | "Comptes" | "Analyse" | "Profil";
const TABS: [Tab, typeof House][] = [["Accueil", House], ["Comptes", Wallet], ["Analyse", BarChart3], ["Profil", User]];

function Frame({ tab, children }: { tab: Tab | null; children: ReactNode }) {
  return (
    <div aria-hidden className="@container w-full md:h-full">
      <div className="flex flex-col overflow-hidden md:h-full rounded-xl border border-line bg-canvas text-[0.625rem] leading-normal text-ink select-none @min-[20rem]:text-[0.75rem] @min-[23rem]:text-[0.8125rem]">
        {children}
        <div className="mt-auto flex items-center justify-between border-t border-line px-[1.4em] py-[0.6em] text-muted">
          {TABS.map(([name, Icon]) => (
            <span key={name} className={cx("flex flex-col items-center gap-[0.2em] text-[0.9em]", name === tab && "font-bold text-navy")}><Icon className="size-[1.6em]" />{name}</span>
          ))}
          <span className="flex size-[3.2em] items-center justify-center rounded-full bg-forest text-on-forest"><Plus className="size-[1.5em]" /></span>
        </div>
      </div>
    </div>
  );
}

function Top({ dark = false, children }: { dark?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-1.5"><KorayaLogo tone={dark ? "dark" : "light"} size={17} /><span className="border border-current px-[0.4em] text-[0.85em]">Personnel</span></span>
      <span className="text-[0.9em]">{children}</span>
    </div>
  );
}

const Estimated = () => <span className="mr-[0.5em] inline-flex h-[0.8em] gap-[0.15em] align-baseline">{[0, 1, 2].map((i) => <span key={i} className="w-[0.18em] bg-current" />)}</span>;

/** The balance of the example account: what was declared, then what was recorded since (59 500 of 248 350 is 24 %). */
export function EstimateBar({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cx("flex gap-1", className)}>
      <span className="w-[24%] border-2 border-hero-accent" />
      <span className="flex-1 bg-hero-accent" />
    </div>
  );
}

const SPLIT = <><span className="w-[66%] bg-forest-hover" /><span className="w-[26%] bg-chart-out" /><span className="flex-1 bg-shell-edge" /></>;

export function PersonalHome() {
  const operations = [
    ["Recharge crédit", "−2 000", "21 déc. · Mobile money", "Déclarée"],
    ["Taxi-moto Tokoin", "−3 500", "20 déc. · Espèces", "Déclarée"],
    ["Banque vers Mobile money", "50 000", "19 déc. · Virement", "Déclarée"],
  ];
  return (
    <Frame tab="Accueil">
      <div className="bg-hero px-[1.5em] pt-[1.5em] pb-[1.6em] text-on-hero">
        <Top dark>21 déc. 2026</Top>
        <p className="mt-[3.4em] flex justify-between"><span><Estimated />Solde estimé</span><span className="text-hero-muted">au 21 déc.</span></p>
        <p className="k-figure mt-[0.15em] text-[4.8em] leading-none">248 350 <span className="font-sans text-[0.28em] tracking-normal">FCFA</span></p>
        <EstimateBar className="mt-[1.4em] h-[1.1em]" />
        <p className="mt-[0.7em] flex justify-between"><b className="tabular">59 500</b><b className="tabular">+188 850</b></p>
        <p className="flex justify-between text-hero-muted"><span>déclarés le 1 déc.</span><span>d’opérations depuis</span></p>
      </div>
      <div className="px-[1.5em] py-[1.3em]">
        <div className="flex h-[0.4em] gap-px">{SPLIT}</div>
        <div className="mt-[0.7em] flex justify-between">
          {[["Banque", "165 000"], ["Mobile money", "64 850"], ["Espèces", "18 500"]].map(([l, v]) => <span key={l}><span className="block text-muted">{l}</span><b className="text-[1.35em] text-navy tabular">{v}</b></span>)}
        </div>
      </div>
      <div className="bg-ivory px-[1.5em] py-[1em]">
        <p className="flex items-baseline justify-between"><span className="font-display text-[1.6em] text-navy">Décembre</span><b className="tabular">285 000 entrés</b></p>
        <div className="mt-[0.5em] flex h-[0.4em] gap-px"><span className="w-[66%] bg-forest-hover" /><span className="flex-1 bg-chart-out" /></div>
        <div className="mt-[0.7em] flex justify-between">
          {[["188 850", "gardés"], ["95 650", "dépensés"], ["500", "de frais"]].map(([v, l]) => <span key={l}><b className="block text-[1.35em] text-navy tabular">{v}</b><span className="text-muted">{l}</span></span>)}
        </div>
      </div>
      <div className="px-[1.5em] pt-[1em]">
        <p className="font-display text-[1.6em] text-navy">Dernières opérations</p>
        {operations.map(([name, amount, detail, origin]) => (
          <div key={name} className="border-b border-line py-[0.6em] last:border-0">
            <p className="flex justify-between font-bold text-navy"><span>{name}</span><span className="tabular">{amount}</span></p>
            <p className="flex justify-between text-muted"><span>{detail}</span><span><span className="mr-[0.4em] inline-block size-[0.7em] border border-navy" />{origin}</span></p>
          </div>
        ))}
      </div>
    </Frame>
  );
}

export function PersonalAccounts() {
  const accounts = [
    ["Banque", "165 000", "3 500 déclarés, +161 500", "66,44 % du total", "bg-forest-hover"],
    ["Mobile money", "64 850", "28 000 déclarés, +36 850", "26,11 % du total", "bg-chart-out"],
    ["Espèces", "18 500", "28 000 déclarés, −9 500", "7,45 % du total", "bg-shell-edge"],
  ];
  return (
    <Frame tab="Comptes">
      <div className="px-[1.5em] pt-[1.5em] pb-[1.5em]">
        <Top>21 déc. 2026</Top>
        <p className="mt-[1em] font-display text-[2.9em] tracking-[-0.02em] text-navy">Comptes</p>
        <p className="mt-[0.4em] flex items-baseline justify-between"><span><Estimated />Total estimé</span><b className="text-[1.5em] text-navy tabular">248 350 FCFA</b></p>
        <div className="mt-[0.6em] flex h-[2.4em] gap-0.5">{SPLIT}</div>
        <div className="mt-[1.4em]">
          {accounts.map(([name, value, detail, share, dot]) => (
            <div key={name} className="border-b border-line py-[1.25em]">
              <p className="flex items-center justify-between"><span className="flex items-center gap-[0.5em] font-display text-[1.6em] text-navy"><span className={cx("size-[0.4em] rounded-full", dot)} />{name}</span><b className="text-[1.45em] text-navy tabular">{value}</b></p>
              <p className="mt-[0.4em] flex justify-between text-[0.92em] text-muted"><span><Estimated />{detail}</span><span>{share}</span></p>
            </div>
          ))}
        </div>
        <div className="mt-[1.4em] bg-ivory px-[1em] py-[0.9em]"><b className="text-navy">Pourquoi un total estimé ?</b><p className="mt-[0.3em] text-muted">KORAYA part des soldes que vous avez déclarés et y ajoute vos opérations.</p></div>
      </div>
    </Frame>
  );
}

export function PersonalHistory() {
  const operations = [
    ["Recharge crédit", "−2 000", "Téléphone · Mobile money", "21 déc. · Déclarée · Comptabilisée"],
    ["Taxi-moto Tokoin", "−3 500", "Transport · Espèces", "20 déc. · Déclarée · Comptabilisée"],
    ["Banque vers Mobile money", "50 000", "Virement · 500 de frais", "19 déc. · Déclarée · Transfert interne"],
    ["Poisson et légumes", "−6 000", "Alimentation · Espèces", "18 déc. · Déclarée · Comptabilisée"],
    ["Pharmacie du Grand Marché", "−8 150", "Santé · Mobile money", "11 déc. · Importée · Comptabilisée"],
  ];
  return (
    <Frame tab={null}>
      <div className="px-[1.5em] pt-[1.5em] pb-[0.9em]">
        <Top><Search className="size-[1.6em] text-navy" /></Top>
        <p className="mt-[0.8em] flex items-baseline justify-between"><span className="font-display text-[2.9em] tracking-[-0.02em] text-navy">Historique</span><span className="text-muted">FCFA</span></p>
        <div className="mt-[0.7em] flex gap-[0.6em]">{["Déc. 2026", "Comptes", "Origine"].map((f) => <span key={f} className="flex flex-1 items-center justify-between bg-ivory px-[0.8em] py-[0.7em] font-bold text-navy">{f}<ChevronDown className="size-[1.1em]" /></span>)}</div>
        <div className="mt-[0.4em]">
          {operations.map(([name, amount, detail, origin]) => (
            <div key={name} className="border-b border-line py-[0.62em] last:border-0">
              <p className="flex justify-between text-[1.08em] font-bold text-navy"><span>{name}</span><span className="tabular">{amount}</span></p>
              <p className="mt-[0.2em] text-muted">{detail}</p><p className="mt-[0.1em] text-[0.92em] text-muted">{origin}</p>
            </div>
          ))}
        </div>
      </div>
    </Frame>
  );
}

export function PersonalAnalysis() {
  // Widths are each category against the largest one.
  const categories = [
    ["Famille et solidarité", "32 000", "w-full"], ["Alimentation", "24 500", "w-[76.6%]"], ["Logement", "20 000", "w-[62.5%]"],
    ["Transport", "9 000", "w-[28.1%]"], ["Santé", "8 150", "w-[25.5%]"], ["Téléphone et internet", "2 000", "w-[6.3%]"],
  ];
  return (
    <Frame tab="Analyse">
      <div className="px-[1.5em] pt-[1.5em] pb-[1.2em]">
        <Top>21 déc. 2026</Top>
        <p className="mt-[0.9em] font-display text-[2.9em] tracking-[-0.02em] text-navy">Analyse</p>
        <p className="text-muted">Dépenses hors frais</p>
        <p className="k-figure text-[2.7em] leading-tight text-navy">95 650 <span className="font-sans text-[0.38em] font-bold tracking-normal">FCFA</span></p>
      </div>
      <div className="flex justify-between bg-ivory px-[1.5em] py-[1.2em]">
        {[["Entrées", "285 000"], ["Frais", "500"], ["Gardés", "188 850"]].map(([l, v]) => <span key={l}><span className="block text-muted">{l}</span><b className="text-[1.35em] text-navy tabular">{v}</b></span>)}
      </div>
      <div className="px-[1.5em] pt-[1.1em] pb-[1.2em]">
        <p className="flex items-baseline justify-between"><span className="font-display text-[1.6em] text-navy">Par catégorie</span><span className="text-muted">FCFA</span></p>
        {categories.map(([name, value, width]) => (
          <div key={name} className="mt-[0.85em]"><p className="flex justify-between text-navy"><span>{name}</span><b className="tabular">{value}</b></p><div className="mt-[0.4em] h-[0.4em] bg-line"><div className={cx("h-full bg-forest-hover", width)} /></div></div>
        ))}
        <p className="mt-[1.2em] text-[0.92em] text-muted">Les virements internes sont exclus des dépenses.</p>
      </div>
    </Frame>
  );
}

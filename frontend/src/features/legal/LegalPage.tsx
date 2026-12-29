import { PageIntro, WRAP } from "@/features/site/parts";
import { SiteHeader } from "@/features/site/SiteHeader";
import { cx } from "@/lib/cx";
import { LEGAL_DRAFT_DATE, type LegalBlock, type LegalText } from "./content";

function Block({ block, label }: { block: LegalBlock; label: string }) {
  if (typeof block === "string") return <p>{block}</p>;
  if ("list" in block) return <ul className="list-disc space-y-2 pl-5">{block.list.map((t) => <li key={t}>{t}</li>)}</ul>;
  // Two columns only: rows wrap instead of scrolling sideways on a phone.
  return (
    <table className="w-full table-fixed border-collapse text-left">
      <caption className="sr-only">{label}</caption>
      <thead><tr>{block.head.map((h) => <th key={h} scope="col" className="border-b-[1.5px] border-navy py-2 pr-4 font-bold text-navy">{h}</th>)}</tr></thead>
      <tbody>{block.rows.map((r) => <tr key={r[0]}>{r.map((c) => <td key={c} className="border-b border-line py-3 pr-4 align-top break-words">{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** One legal text of the trial period: its draft status first, what is still missing last. */
export function LegalPage({ text, path }: { text: LegalText; path: string }) {
  const heading = "font-display text-2xl leading-tight tracking-[-0.02em] text-navy sm:text-[1.75rem]";
  return (
    <>
      <SiteHeader current={path} />
      <main id="main">
        <PageIntro title={text.title} long />
        <div className={cx(WRAP, "pb-16 sm:pb-24")}>
          <div className="max-w-[46rem] space-y-10 leading-relaxed text-ink">
            <div className="rounded-xl bg-hero-accent p-5 text-navy sm:p-6">
              <p className="font-bold">Projet de texte, version d’essai</p>
              <p className="mt-1">KORAYA n’est pas encore officiellement ouvert. Ce texte du {LEGAL_DRAFT_DATE} montre ce qui est prévu. Un juriste doit encore le relire, et il peut changer.</p>
            </div>
            {text.sections.map((s) => (
              <section key={s.title} className="space-y-3"><h2 className={heading}>{s.title}</h2>{s.blocks.map((b, i) => <Block key={i} block={b} label={s.title} />)}</section>
            ))}
            <section className="space-y-3 border-t-[1.5px] border-navy pt-8"><h2 className={heading}>Ce qui reste à compléter avant l’ouverture</h2><Block block={{ list: text.missing }} label="" /></section>
          </div>
        </div>
      </main>
    </>
  );
}

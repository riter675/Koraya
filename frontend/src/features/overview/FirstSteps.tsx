import { Check } from "lucide-react";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Panel } from "@/components/ui/DataTable";
import { cx } from "@/lib/cx";

export interface SetupState { hasSource: boolean; hasAccount: boolean; hasImport: boolean }

const STEPS = [
  { key: "hasSource", title: "Déclarer une source", text: "La banque, l'opérateur mobile money ou la caisse d'où viennent vos relevés.", path: "/sources", action: "Déclarer une source" },
  { key: "hasAccount", title: "Ajouter un compte", text: "Un compte par devise, dans cette source. Les relevés importés s'y rangent.", path: "/sources", action: "Ajouter un compte" },
  { key: "hasImport", title: "Importer un premier relevé", text: "Un fichier CSV ou XLSX. Un aperçu vous laisse vérifier les colonnes avant de lancer l'import.", path: "/imports/new", action: "Importer un relevé" },
] as const;

/**
 * What is left before KORAYA has figures to show. Each step is ticked from what the organization really holds, and the
 * block disappears once the first statement is imported: nothing to dismiss, nothing to inflate.
 */
export function FirstSteps({ base, state }: { base: string; state: SetupState }) {
  const done = STEPS.filter((s) => state[s.key]).length;
  const next = STEPS.find((s) => !state[s.key]);
  if (!next) return null;
  return (
    <Panel className="mb-10 p-5 md:p-6">
      <section aria-labelledby="first-steps">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="first-steps" className="k-section text-navy">Premiers pas</h2>
          <p className="text-sm text-muted tabular">{done} sur {STEPS.length} {done > 1 ? "faites" : "faite"}</p>
        </div>
        <ol className="mt-4 flex flex-col divide-y divide-line">
          {STEPS.map((s, i) => {
            const ok = state[s.key];
            const current = s === next;
            return (
              <li key={s.key} aria-current={current ? "step" : undefined} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
                <span aria-hidden className={cx("flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold", ok ? "border-forest bg-forest text-on-forest" : current ? "border-navy text-navy" : "border-line text-muted")}>
                  {ok ? <Check className="size-4" /> : i + 1}
                </span>
                <div className="min-w-0 flex-1 basis-52">
                  <p className={cx("text-[0.9375rem] font-semibold", ok || current ? "text-navy" : "text-muted")}>{s.title}{ok ? <span className="sr-only"> (fait)</span> : null}</p>
                  {ok ? null : <p className="mt-0.5 text-sm text-muted">{s.text}</p>}
                </div>
                {current ? <ButtonLink href={base + s.path} className="max-sm:w-full">{s.action}</ButtonLink> : null}
              </li>
            );
          })}
        </ol>
      </section>
    </Panel>
  );
}

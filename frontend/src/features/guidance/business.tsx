"use client";
import { ArrowRight, Check, Circle } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Panel } from "@/components/ui/DataTable";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatRelative } from "@/lib/formatting/dates";
import { useDismissFirstSteps, useFirstSteps, useInsightFeedback, useMarkRead, useNotifications, usePreferences, useUsageMeasurement, type Insight } from "./queries";
import { describeReminder, INSIGHT_QUESTION, REMINDERS, USAGE } from "./wording";

// KORAYA Entreprise look. Personnel has its own in personal.tsx: the two spaces stay distinct.

const STEPS: Record<string, { label: string; href: string; why: string }> = {
  ACCOUNT_ADDED: { label: "Ajouter un compte", href: "/sources", why: "Déclarez la banque, l'opérateur mobile money ou la caisse, puis ses comptes." },
  STATEMENT_IMPORTED: { label: "Importer un relevé", href: "/imports/new", why: "Un fichier CSV ou XLSX. Vous vérifiez les colonnes avant de lancer l'import." },
  SECOND_PERSON: { label: "Inviter une deuxième personne", href: "/members", why: "Une dépense est approuvée par une autre personne que son auteur." },
  FIRST_EXPENSE: { label: "Soumettre une dépense", href: "/expenses/new", why: "Elle part en brouillon, puis vous la soumettez pour approbation." },
  FIRST_DECISION: { label: "Décider d'une dépense ou d'un rapprochement", href: "/expenses", why: "Approuvez ou refusez ce qui attend une décision." },
};

/** First useful actions, read by the backend from what exists. Hidden once done, or for good when the person says so. */
export function FirstSteps({ orgId }: { orgId: string }) {
  const q = useFirstSteps(orgId);
  const dismiss = useDismissFirstSteps(orgId);
  if (!q.data?.visible) return null;
  const steps = (q.data.steps ?? []).filter((s) => s.key && STEPS[s.key]);
  const next = steps.find((s) => !s.done);
  return (
    <section aria-labelledby="first-steps" className="mb-10">
      <Panel className="p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="first-steps" className="font-display text-2xl text-navy">Premiers pas</h2>
          <p className="text-sm text-muted">{q.data.done} sur {steps.length}</p>
        </div>
        <ul className="mt-2 divide-y divide-line">
          {steps.map((s) => {
            const step = STEPS[s.key!]!;
            return (
              <li key={s.key}>
                {s.done ? (
                  <p className="flex min-h-11 items-center gap-3 text-sm text-muted"><Check aria-hidden className="size-4 text-forest" />{step.label}<span className="sr-only"> : fait</span></p>
                ) : s === next ? (
                  <div className="flex flex-wrap items-center gap-3 py-3">
                    <Circle aria-hidden className="size-4 shrink-0 text-navy" />
                    <p className="min-w-0 flex-1 basis-52 text-sm text-navy">{step.why}</p>
                    <ButtonLink href={`/app/${orgId}${step.href}`} className="max-sm:w-full">{step.label}</ButtonLink>
                  </div>
                ) : (
                  <Link href={`/app/${orgId}${step.href}`} className="group flex min-h-11 items-center gap-3 text-sm font-medium text-navy hover:bg-canvas">
                    <Circle aria-hidden className="size-4 text-muted" />{step.label}<ArrowRight aria-hidden className="ml-auto size-4 text-link" />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
        <FormError error={dismiss.error} />
        <Button variant="ghost" size="sm" className="mt-2 -ml-3.5" loading={dismiss.isPending} onClick={() => dismiss.mutate()}>Ne plus afficher</Button>
      </Panel>
    </section>
  );
}

/** One question, two equal answers, never in the way. */
export function InsightFeedback({ orgId, insight, period }: { orgId: string; insight: Insight; period: string }) {
  const { answer, rate } = useInsightFeedback(orgId, insight, period);
  if (!answer.data) return null;
  const given = answer.data.useful ?? null;
  return (
    <div role="group" aria-label={INSIGHT_QUESTION[insight]} className="flex flex-wrap items-center gap-3 text-sm">
      <span className="text-muted">{INSIGHT_QUESTION[insight]}</span>
      {[true, false].map((u) => (
        <Button key={String(u)} size="sm" variant="secondary" aria-pressed={given === u} disabled={rate.isPending} onClick={() => rate.mutate(u)}>
          {given === u ? <Check aria-hidden className="size-4" /> : null}{u ? "Utile" : "Pas utile"}
        </Button>
      ))}
      <span role="status" className="text-xs text-muted">{rate.isSuccess ? "Merci, c'est noté." : rate.isError ? "Votre réponse n'a pas été enregistrée." : ""}</span>
    </div>
  );
}

export function ReminderList() {
  const q = useNotifications();
  const read = useMarkRead();
  if (q.isPending) return <Skeleton className="h-20" />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;
  const items = q.data.items ?? [];
  if (items.length === 0) return <p className="text-sm text-muted">Aucun rappel pour l&apos;instant.</p>;
  return (
    <ul className="divide-y divide-line k-panel">
      {items.map((n) => {
        const d = describeReminder(n);
        return (
          <li key={n.id}>
            <Link href={d.href} onClick={() => { if (!n.read) read.mutate(n.id!); }} className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-canvas">
              <span className={n.read ? "text-muted" : "font-semibold text-navy"}>{n.read ? null : <span className="sr-only">Non lu : </span>}{d.text}</span>
              <span className="shrink-0 text-xs text-muted">{formatRelative(n.createdAt)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function ReminderPreferences() {
  const { list, choose } = usePreferences();
  if (list.isPending) return <Skeleton className="h-28" />;
  if (list.isError) return <ErrorPanel error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <div className="flex flex-col gap-4">
      <FormError error={choose.error} />
      {list.data.map((p) => {
        const r = REMINDERS[p.kind!];
        const set = (change: { inApp?: boolean; email?: boolean }) => choose.mutate({ kind: p.kind!, inApp: p.inApp!, email: p.email!, ...change });
        return (
          <fieldset key={p.kind} disabled={choose.isPending} className="border-b border-line pb-4">
            <legend className="text-sm font-semibold text-navy">{r.label}</legend>
            <p className="text-xs text-muted">{r.when}</p>
            <div className="mt-1 flex flex-wrap gap-x-6">
              <label className="flex min-h-11 items-center gap-2.5 text-sm"><input type="checkbox" className="size-4 accent-forest" checked={p.inApp} onChange={(e) => set({ inApp: e.target.checked })} />Dans KORAYA</label>
              <label className="flex min-h-11 items-center gap-2.5 text-sm"><input type="checkbox" className="size-4 accent-forest" checked={p.email} onChange={(e) => set({ email: e.target.checked })} />Par e-mail</label>
            </div>
          </fieldset>
        );
      })}
      <p className="text-xs text-muted">Deux e-mails par semaine au plus, sans montant ni nom. Ils s&apos;arrêtent d&apos;eux-mêmes si vous ne revenez pas.</p>
    </div>
  );
}

/** [once]: asks only while no choice was made (overview). Otherwise the setting, always changeable. */
export function UsageChoice({ once = false }: { once?: boolean }) {
  const { state, choose } = useUsageMeasurement();
  if (!state.data?.available) return once ? null : <p className="text-sm text-muted">KORAYA ne mesure pas votre utilisation.</p>;
  const granted = state.data.granted ?? null;
  if (once && granted !== null) return null;
  const body = (
    <>
      <p className="text-sm font-semibold text-navy">{USAGE.question}</p>
      <p className="mt-1 max-w-2xl text-sm text-muted">{USAGE.explain} {USAGE.withdraw}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" aria-pressed={granted === false} disabled={choose.isPending} onClick={() => choose.mutate(false)}>{granted === false ? <Check aria-hidden className="size-4" /> : null}Refuser</Button>
        <Button size="sm" variant="secondary" aria-pressed={granted === true} disabled={choose.isPending} onClick={() => choose.mutate(true)}>{granted === true ? <Check aria-hidden className="size-4" /> : null}Accepter</Button>
      </div>
      <FormError error={choose.error} />
    </>
  );
  return once ? <section aria-label={USAGE.title} className="mt-10"><Panel className="p-5">{body}</Panel></section> : <div>{body}</div>;
}

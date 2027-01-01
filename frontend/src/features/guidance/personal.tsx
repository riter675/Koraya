"use client";
import Link from "next/link";
import { ErrorBanner, Skeleton } from "@/components/personal/States";
import { useInsightFeedback, useMarkRead, useNotifications, usePreferences, useUsageMeasurement, type Insight } from "./queries";
import { describeReminder, INSIGHT_QUESTION, REMINDERS, USAGE } from "./wording";

// KORAYA Personnel look (ps-* classes). Only what concerns a personal space: no organization reminder is shown here.

export function PersonalFeedback({ spaceId, insight, period }: { spaceId: string; insight: Insight; period: string }) {
  const { answer, rate } = useInsightFeedback(spaceId, insight, period);
  if (!answer.data) return null;
  const given = answer.data.useful ?? null;
  return (
    <section className="ps-card ps-stack" data-gap="12" aria-labelledby="ps-useful">
      <h2 id="ps-useful" className="ps-heading">{INSIGHT_QUESTION[insight]}</h2>
      <div className="ps-actions">
        {[true, false].map((u) => (
          <button key={String(u)} type="button" className="ps-button" data-variant="quiet" data-size="small" aria-pressed={given === u} disabled={rate.isPending} onClick={() => rate.mutate(u)}>
            {given === u ? "✓ " : ""}{u ? "Utile" : "Pas utile"}
          </button>
        ))}
      </div>
      <p role="status" className="ps-caption ps-muted">{rate.isSuccess ? "Merci, c'est noté." : rate.isError ? "Votre réponse n'a pas été enregistrée." : ""}</p>
    </section>
  );
}

export function PersonalReminders() {
  const list = useNotifications();
  const read = useMarkRead();
  const { list: prefs, choose } = usePreferences();
  const pref = prefs.data?.find((p) => p.kind === "MONTHLY_SUMMARY");
  const items = (list.data?.items ?? []).filter((n) => n.kind === "MONTHLY_SUMMARY");
  if (prefs.isPending) return <Skeleton shape="block" />;
  if (prefs.isError) return <ErrorBanner error={prefs.error} onRetry={() => void prefs.refetch()} />;
  const set = (change: { inApp?: boolean; email?: boolean }) => choose.mutate({ kind: "MONTHLY_SUMMARY", inApp: pref?.inApp ?? false, email: pref?.email ?? false, ...change });
  return (
    <div className="ps-stack" data-gap="16">
      {items.length > 0 ? (
        <ul className="ps-rows" aria-label="Vos rappels">
          {items.slice(0, 6).map((n) => {
            const d = describeReminder(n);
            return <li key={n.id}><Link href={d.href} className="ps-story-link" onClick={() => { if (!n.read) read.mutate(n.id!); }}>{n.read ? "" : "Nouveau · "}{d.text}</Link></li>;
          })}
        </ul>
      ) : null}
      {pref ? (
        <fieldset className="ps-fieldset" disabled={choose.isPending}>
          <legend className="ps-heading">{REMINDERS.MONTHLY_SUMMARY.label}</legend>
          <p className="ps-support">{REMINDERS.MONTHLY_SUMMARY.when}</p>
          <label className="ps-choice"><input type="checkbox" checked={pref.inApp} onChange={(e) => set({ inApp: e.target.checked })} /><span>Dans KORAYA</span></label>
          <label className="ps-choice"><input type="checkbox" checked={pref.email} onChange={(e) => set({ email: e.target.checked })} /><span>Par e-mail</span></label>
        </fieldset>
      ) : null}
      {choose.isError ? <ErrorBanner error={choose.error} /> : null}
      <p className="ps-caption ps-muted">Rien n&apos;est envoyé sans votre choix. L&apos;e-mail ne contient aucun montant.</p>
    </div>
  );
}

/** [once]: asks only while no choice was made (arrival). Otherwise the setting. Both answers look the same. */
export function PersonalUsageChoice({ once = false }: { once?: boolean }) {
  const { state, choose } = useUsageMeasurement();
  if (!state.data?.available) return once ? null : <p className="ps-support">KORAYA ne mesure pas votre utilisation.</p>;
  const granted = state.data.granted ?? null;
  return (
    <section className="ps-card ps-stack" data-gap="12" aria-label={USAGE.title}>
      <p className="ps-heading">{USAGE.question}</p>
      <p className="ps-support">{USAGE.explain} {USAGE.withdraw}</p>
      <div className="ps-actions">
        {[false, true].map((g) => (
          <button key={String(g)} type="button" className="ps-button" data-variant="quiet" data-size="small" aria-pressed={granted === g} disabled={choose.isPending} onClick={() => choose.mutate(g)}>
            {granted === g ? "✓ " : ""}{g ? "Accepter" : "Refuser"}
          </button>
        ))}
      </div>
      {once ? <p className="ps-caption ps-muted">Vous pouvez continuer sans répondre : rien n&apos;est alors mesuré.</p> : null}
      {choose.isError ? <ErrorBanner error={choose.error} /> : null}
    </section>
  );
}

"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, Compass, Search, Send } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/DataTable";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { formatDateTime } from "@/lib/formatting/dates";
import { readTour, writeTour } from "@/features/tour/tourState";
import { FAQ } from "./faq";

type Category = NonNullable<Schemas["CreateSupportRequest"]["category"]>;
const CATEGORIES: { value: Category; label: string; hint: string }[] = [
  { value: "QUESTION", label: "Question", hint: "Comment faire quelque chose dans KORAYA." },
  { value: "BUG", label: "Problème technique", hint: "Un écran qui ne marche pas, un message d'erreur, une donnée fausse." },
  { value: "COMPLAINT", label: "Réclamation", hint: "Vous n'êtes pas satisfait et voulez que ce soit traité." },
  { value: "SUGGESTION", label: "Suggestion", hint: "Une idée pour améliorer le produit." },
];
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label])) as Record<Category, string>;
const MESSAGE_MAX = 5000;

export function HelpPage() {
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Aide" title="Comment pouvons-nous vous aider ?"
        description="Les réponses aux questions les plus fréquentes, et un formulaire pour nous écrire si vous ne trouvez pas." />
      <div className="grid gap-10 py-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <FaqList />
        <div className="flex flex-col gap-6">
          <TourPanel />
          <ContactForm />
          <MyRequests />
        </div>
      </div>
    </>
  );
}

/** Lowercase, without accents: "réconciliation" and "reconciliation" find the same answers. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function FaqList() {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => {
    const q = fold(query.trim());
    return FAQ.map((g) => ({ ...g, items: q ? g.items.filter((i) => fold(`${i.q} ${i.a}`).includes(q)) : g.items }))
      .filter((g) => g.items.length > 0);
  }, [query]);
  return (
    <section aria-labelledby="faq-title" className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h2 id="faq-title" className="text-lg font-semibold text-navy">Questions fréquentes</h2>
        <label className="relative block">
          <span className="sr-only">Rechercher dans les questions</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher : import, budget, mot de passe…"
            className="h-11 w-full rounded-sm border border-field bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-muted/80 focus:border-forest focus:shadow-[0_0_0_4px_var(--color-focus-halo)] focus:outline-none" />
        </label>
      </div>
      {groups.length === 0 ? (
        <p role="status" className="rounded-lg border border-dashed border-line px-5 py-6 text-sm text-muted">
          Aucune réponse ne correspond à « {query} ». Écrivez-nous avec le formulaire, nous vous répondrons par e-mail.
        </p>
      ) : groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-2">
          <h3 className="k-eyebrow text-forest">{g.title}</h3>
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
            {g.items.map((i) => (
              <li key={i.q}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-medium text-ink hover:text-forest [&::-webkit-details-marker]:hidden">
                    {i.q}
                    <ChevronDown aria-hidden className="size-4 shrink-0 text-muted transition-transform duration-[var(--duration-transition)] group-open:rotate-180" />
                  </summary>
                  <p className="px-5 pb-4 text-sm leading-relaxed text-muted">{i.a}</p>
                </details>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

const noSubscribe = () => () => undefined;

/** Starts, resumes or replays the product tour: the next workspace page opens it at the chosen step. */
function TourPanel() {
  const router = useRouter();
  const params = useSearchParams();
  // Read from the cookie in the browser only; the server renders the neutral "start" variant.
  const tour = useSyncExternalStore(noSubscribe, () => JSON.stringify(readTour()), () => JSON.stringify({ kind: "new" }));
  const state = JSON.parse(tour) as ReturnType<typeof readTour>;
  const org = params.get("org");
  function go(step: number) {
    writeTour({ kind: "go", step });
    router.push(org && /^[0-9a-f-]{36}$/i.test(org) ? `/app/${org}` : "/app");
  }
  const paused = state.kind === "paused" && state.step > 0 ? state.step : null;
  return (
    <Panel className="flex items-start gap-3 p-5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-forest-soft text-forest"><Compass aria-hidden className="size-5" /></span>
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-navy">Visite guidée</h2>
        <p className="mt-1 text-sm text-muted">Les écrans utiles pour votre rôle, en une minute.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {paused !== null ? (
            <>
              <Button size="sm" onClick={() => go(paused)}>Reprendre à l&apos;étape {paused + 1}</Button>
              <Button size="sm" variant="ghost" onClick={() => go(0)}>Recommencer</Button>
            </>
          ) : <Button size="sm" variant="secondary" onClick={() => go(0)}>{state.kind === "done" ? "Revoir la visite" : "Lancer la visite"}</Button>}
        </div>
      </div>
    </Panel>
  );
}

function ContactForm() {
  const params = useSearchParams();
  const qc = useQueryClient();
  const [category, setCategory] = useState<Category>("QUESTION");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [fieldErr, setFieldErr] = useState<{ subject?: string; message?: string }>({});
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errors = {
      subject: subject.trim().length < 3 ? "Indiquez un objet (3 caractères minimum)." : undefined,
      message: message.trim().length < 10 ? "Décrivez votre demande (10 caractères minimum)." : undefined,
    };
    setFieldErr(errors);
    if (errors.subject || errors.message) return;
    setErr(null); setBusy(true);
    try {
      // Context for whoever answers: the organization and page the help link was opened from, when it is an in-app path.
      const from = params.get("from");
      const org = params.get("org");
      const created = await unwrap(api.POST("/api/v1/me/support-requests", {
        body: {
          category, subject: subject.trim(), message: message.trim(),
          organizationId: org && /^[0-9a-f-]{36}$/i.test(org) ? org : undefined,
          page: from && /^\/app[A-Za-z0-9/_-]*$/.test(from) ? from : undefined,
        },
      }));
      setSent(created.reference ?? "");
      setSubject(""); setMessage("");
      void qc.invalidateQueries({ queryKey: keys.me("support-requests") });
    } catch (e2) {
      setErr(e2);
    } finally { setBusy(false); }
  }

  if (sent !== null) {
    return (
      <Panel className="flex flex-col gap-3 p-6">
        <CheckCircle2 aria-hidden className="size-6 text-forest" />
        <h2 className="text-base font-semibold text-navy">Demande envoyée</h2>
        <p role="status" className="text-sm text-muted">
          Votre référence est <strong className="font-mono text-ink">{sent}</strong>. Vous venez de la recevoir par e-mail,
          et nous vous répondrons à la même adresse.
        </p>
        <div><Button variant="secondary" size="sm" onClick={() => setSent(null)}>Écrire une autre demande</Button></div>
      </Panel>
    );
  }

  const hint = CATEGORIES.find((c) => c.value === category)?.hint;
  return (
    <Panel className="p-6">
      <h2 className="text-base font-semibold text-navy">Nous écrire</h2>
      <p className="mt-1 text-sm text-muted">Réponse par e-mail, avec une référence pour suivre votre demande.</p>
      <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-4">
        <FormError error={err} />
        <SelectField label="Type de demande" value={category} onChange={(e) => setCategory(e.target.value as Category)} hint={hint}>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </SelectField>
        <TextField label="Objet" required maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} error={fieldErr.subject}
          placeholder="Ex. : mon import CSV est refusé" />
        <TextAreaField label="Votre message" required rows={6} maxLength={MESSAGE_MAX} value={message} onChange={(e) => setMessage(e.target.value)}
          error={fieldErr.message} hint={`Ce que vous faisiez, ce que vous attendiez, ce qui s'est passé. ${message.length} / ${MESSAGE_MAX}`} />
        <p className="text-xs text-muted">N&apos;indiquez ni mot de passe, ni code de connexion, ni coordonnées bancaires complètes.</p>
        <div><Button type="submit" loading={busy}><Send aria-hidden className="size-4" />Envoyer</Button></div>
      </form>
    </Panel>
  );
}

function MyRequests() {
  const q = useQuery({
    queryKey: keys.me("support-requests"),
    queryFn: () => unwrap(api.GET("/api/v1/me/support-requests")),
  });
  if (q.isPending) return <TableSkeleton rows={2} cols={2} />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;
  const items = q.data ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="my-requests" className="flex flex-col gap-3">
      <h2 id="my-requests" className="text-base font-semibold text-navy">Mes demandes</h2>
      <ul className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
        {items.map((r: Schemas["SupportRequestView"]) => (
          <li key={r.id} className="flex items-start justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">{r.subject}</p>
              <p className="text-xs text-muted"><span className="font-mono">{r.reference}</span> · {CATEGORY_LABEL[r.category as Category] ?? r.category} · {formatDateTime(r.createdAt)}</p>
            </div>
            <Badge tone={r.status === "OPEN" ? "info" : "neutral"}>{r.status === "OPEN" ? "En cours" : "Traitée"}</Badge>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">Une question urgente sur la sécurité de votre compte ? Changez votre mot de passe depuis <Link href="/app/account" className="text-forest underline underline-offset-2">Mon compte</Link>, puis écrivez-nous.</p>
    </section>
  );
}

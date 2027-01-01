"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Amount } from "@/components/finance/Amount";
import { FinancialPeriodSelector } from "@/components/finance/FinancialPeriodSelector";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/DataTable";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useAccounts } from "@/features/financial-data/queries";
import { api, newIdempotencyKey, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { cx } from "@/lib/cx";
import { formatDate, presetPeriod, type Period } from "@/lib/formatting/dates";
import { formatMoney } from "@/lib/formatting/money";

function Side({ orgId, title, accountId, period, selected, onSelect }: { orgId: string; title: string; accountId: string; period: Period; selected: string | null; onSelect: (t: Schemas["TransactionView"]) => void }) {
  const [q, setQ] = useState("");
  const list = useQuery({
    queryKey: keys.scoped(orgId, "transactions", "list", { accountId, ...period, reconciliation: "UNRECONCILED", q }, 0),
    enabled: Boolean(accountId),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/transactions", { params: { path: { orgId }, query: { accountId, from: period.from, to: period.to, reconciliation: "UNRECONCILED", q: q || undefined, page: 0, size: 100 } } })),
    placeholderData: (p) => p,
  });
  return (
    <Panel className="flex flex-col lg:min-h-80">
      <div className="flex items-end gap-3 border-b border-line p-3">
        <p className="pb-2 text-sm font-semibold text-navy">{title}</p>
        <TextField label="Filtrer" className="flex-1" placeholder="Libellé ou référence" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!accountId ? <p className="p-4 text-sm text-muted">Choisissez un compte.</p> : list.isPending ? <TableSkeleton rows={5} cols={2} /> : list.isError ? <div className="p-3"><ErrorPanel error={list.error} onRetry={() => void list.refetch()} /></div> : (
        <ul aria-label={`${title} : lignes non rapprochées`} className="max-h-[28rem] flex-1 divide-y divide-line overflow-y-auto">
          {(list.data.items ?? []).length === 0 ? <li className="p-4 text-sm text-muted">Aucune transaction non rapprochée sur la période.</li> : list.data.items!.map((t) => (
            <li key={t.id}>
              <button type="button" aria-pressed={selected === t.id} onClick={() => onSelect(t)}
                className={cx("grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] gap-2 px-3 py-2 text-left text-sm hover:bg-canvas", selected === t.id && "bg-forest-soft ring-1 ring-forest ring-inset")}>
                <span className="min-w-0"><span className="block truncate font-medium">{t.description}</span><span className="text-xs text-muted tabular">{formatDate(t.bookingDate)}{t.externalRef ? ` · ${t.externalRef}` : ""}</span></span>
                <Amount amountMinor={t.amountMinor} currency={t.currency} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.data && (list.data.totalItems ?? 0) > 100 ? <p className="border-t border-line px-3 py-2 text-xs text-muted">100 premières sur {list.data.totalItems} : affinez avec le filtre ou la période.</p> : null}
    </Panel>
  );
}

/** Manual pairing of a statement line with a book entry; amount differences require another person's approval. */
export function ManualMatch({ orgId }: { orgId: string }) {
  const accounts = useAccounts(orgId);
  const qc = useQueryClient();
  const notify = useToast();
  const [stmtAcc, setStmtAcc] = useState("");
  const [bookAcc, setBookAcc] = useState("");
  const [period, setPeriod] = useState<Period>(presetPeriod("month"));
  const [s, setS] = useState<Schemas["TransactionView"] | null>(null);
  const [b, setB] = useState<Schemas["TransactionView"] | null>(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newIdempotencyKey());
  useEffect(() => { key.current = newIdempotencyKey(); }, [s?.id, b?.id, note]);

  const sameCurrency = s && b && s.currency === b.currency;
  const diff = s && b && sameCurrency ? BigInt(s.amountMinor ?? 0) - BigInt(b.amountMinor ?? 0) : null;

  async function submit() {
    if (!s || !b) return;
    setErr(null); setBusy(true);
    try {
      await unwrap(api.POST("/api/v1/organizations/{orgId}/reconciliation/matches", { params: { path: { orgId }, header: { "Idempotency-Key": key.current } }, body: { statementTransactionId: s.id!, bookTransactionId: b.id!, note: note.trim() || null } }));
      notify({ kind: "success", text: "Rapprochement proposé. Il doit être confirmé dans « À valider »." });
      setS(null); setB(null); setNote("");
      await qc.invalidateQueries({ queryKey: keys.scoped(orgId) });
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <SelectField label="Compte de relevé" value={stmtAcc} onChange={(e) => { setStmtAcc(e.target.value); setS(null); }}>
          <option value="">Choisir…</option>
          {accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
        </SelectField>
        <SelectField label="Compte des livres" value={bookAcc} onChange={(e) => { setBookAcc(e.target.value); setB(null); }}>
          <option value="">Choisir…</option>
          {accounts.data?.filter((a) => a.id !== stmtAcc).map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
        </SelectField>
      </div>
      <FinancialPeriodSelector value={period} onChange={setPeriod} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Side orgId={orgId} title="Relevé" accountId={stmtAcc} period={period} selected={s?.id ?? null} onSelect={setS} />
        <Side orgId={orgId} title="Livres" accountId={bookAcc} period={period} selected={b?.id ?? null} onSelect={setB} />
      </div>
      <FormError error={err} />
      <Panel className="flex lg:sticky lg:bottom-4 flex-col gap-3 p-4 shadow-overlay md:flex-row md:items-end">
        <div className="flex-1 text-sm" aria-live="polite">
          {!s || !b ? <p className="text-muted">Sélectionnez une ligne de chaque côté.</p>
            : !sameCurrency ? <p className="font-medium text-danger">Devises différentes ({s.currency} / {b.currency}) : rapprochement impossible.</p>
            : diff === 0n ? <p className="font-medium text-success">Montants identiques ({formatMoney(s.amountMinor ?? 0, s.currency!)}).</p>
            : <p className="font-medium text-warning">Écart de {formatMoney(diff! < 0n ? -diff! : diff!, s.currency!)} : la confirmation exigera une autre personne habilitée.</p>}
        </div>
        <TextField label="Note" className="md:w-72" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        <Button onClick={() => void submit()} loading={busy} disabled={!s || !b || !sameCurrency}><Link2 aria-hidden className="size-4" />Proposer le rapprochement</Button>
      </Panel>
    </div>
  );
}

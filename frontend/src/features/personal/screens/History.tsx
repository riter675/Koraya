"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Search, X } from "lucide-react";
import { Segmented } from "@/components/personal/Segmented";
import { useEffect, useId, useState } from "react";
import { useOpenAdd } from "@/components/personal/AddContext";
import { EmptyState, ErrorBanner, Loading, Skeleton } from "@/components/personal/States";
import { useAccounts, useCategories, useHistory, useTransfersFor } from "../data";
import { EMPTY_FILTER, MAX_QUERY, historySearch, isFiltered, type HistoryFilter, type HistoryKind, type HistoryState } from "../history";
import { todayInLome } from "../onboarding";
import { currencyLabel, dayHeading, groupByDay, longDate, shortDate } from "../present";
import { OperationRow } from "../parts/OperationRow";
import { TransferDetailsNotice } from "../parts/TransferDetailsNotice";

const KINDS: { value: HistoryKind; label: string }[] = [
  { value: "all", label: "Tout" },
  { value: "out", label: "Sorties" },
  { value: "in", label: "Entrées" },
];

const STATES: { state: HistoryState; label: string }[] = [
  { state: "all", label: "Toutes" },
  { state: "counted", label: "Comptées dans les totaux" },
  { state: "excluded", label: "Exclues des totaux" },
  { state: "cancelled", label: "Annulées" },
];

/** Waits for typing to pause before searching, so each key press is not a request. */
const SEARCH_DELAY_MS = 300;

/**
 * Historique (F-History, lot P3.4). Every filter is sent to the backend; the count is the backend's total for that
 * filter. The filter lives in the URL (replaced, not pushed), so the back button from an operation returns here as
 * it was. Both legs of a transfer are listed, each in its own account: here a row is a row.
 */
export function History({ initial }: { initial: HistoryFilter }) {
  const router = useRouter();
  const [filter, setFilter] = useState(initial);
  const [text, setText] = useState(initial.q);
  const ids = { q: useId(), account: useId(), state: useId() };

  // The search text joins the filter once typing pauses.
  useEffect(() => {
    if (text === filter.q) return;
    const t = setTimeout(() => setFilter((f) => ({ ...f, q: text })), SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [text, filter.q]);

  useEffect(() => {
    router.replace(`/app/personnel/historique${historySearch(filter)}`, { scroll: false });
  }, [filter, router]);

  const set = (patch: Partial<HistoryFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const accounts = useAccounts();
  const active = (accounts.data ?? []).filter((a) => !a.archived);

  return (
    <div className="ps-stack" data-gap="24">
      <Link href="/app/personnel" className="ps-back ps-narrow-only"><ChevronLeft aria-hidden size={20} />Accueil</Link>
      <div className="ps-search-head">
        <h1 className="ps-title">Historique</h1>
        <div role="search" className="ps-field ps-search-field">
          <label htmlFor={ids.q} className="ps-label">Rechercher</label>
          <div className="ps-search">
            <Search aria-hidden size={20} className="ps-search-icon" />
            <input
              id={ids.q} type="search" className="ps-input" value={text} maxLength={MAX_QUERY} autoComplete="off"
              enterKeyHint="search" placeholder="Libellé, référence…" onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); set({ q: text }); } }}
            />
          </div>
        </div>
      </div>

      <div role="group" className="ps-stack ps-filters" data-gap="12" aria-label="Filtrer l'historique">
        <div className="ps-field">
          <label htmlFor={ids.account} className="ps-label">Compte</label>
          <select id={ids.account} className="ps-input" value={filter.accountId ?? ""} onChange={(e) => set({ accountId: e.target.value || null })}>
            <option value="">Tous</option>
            {active.map((a) => <option key={a.id} value={a.id}>{a.name} · {currencyLabel(a.currency ?? "")}</option>)}
            {/* An account from the URL that is not (or no longer) listed stays selectable, so the filter is never silent. */}
            {filter.accountId && accounts.data && !active.some((a) => a.id === filter.accountId) ? <option value={filter.accountId}>Compte archivé ou inconnu</option> : null}
          </select>
        </div>

        <div className="ps-field">
          <label htmlFor={ids.state} className="ps-label">État</label>
          <select id={ids.state} className="ps-input" value={filter.state} onChange={(e) => set({ state: e.target.value as HistoryState })}>
            {STATES.map((s) => <option key={s.state} value={s.state}>{s.label}</option>)}
          </select>
        </div>
        <Segmented label="Sens de l'opération" value={filter.kind} onChange={(kind) => set({ kind })} options={KINDS} />
        <p className="ps-caption ps-muted">Un virement entre vos comptes apparaît deux fois, une ligne par compte, du côté de son sens.</p>
        <AnalysisFilters filter={filter} onClear={(patch) => set(patch)} />
      </div>

      <Results filter={filter} onReset={() => { setText(""); setFilter(EMPTY_FILTER); }} />
    </div>
  );
}

function Results({ filter, onReset }: { filter: HistoryFilter; onReset: () => void }) {
  const history = useHistory(filter);
  const items = history.data?.items;
  const transfers = useTransfersFor(items);
  const openAdd = useOpenAdd();
  const today = todayInLome();

  if (history.isPending) return <Loading what="de l'historique"><Skeleton shape="block" /></Loading>;
  if (history.isError && !history.data) return <ErrorBanner error={history.error} onRetry={() => void history.refetch()} />;
  const rows = items ?? [];
  const total = history.data?.totalItems ?? 0;

  if (rows.length === 0) {
    return isFiltered(filter) ? (
      <EmptyState title="Aucune opération ne correspond" text="Essayez un autre mot, un autre compte ou un autre état."
        action={<button type="button" className="ps-button" data-variant="quiet" onClick={onReset}>Effacer les filtres</button>} />
    ) : (
      <EmptyState title="Aucune opération pour l'instant" text="Vos dépenses, entrées et virements apparaîtront ici."
        action={openAdd ? <button type="button" className="ps-button" data-variant="quiet" onClick={openAdd}>Noter une opération</button> : undefined} />
    );
  }

  return (
    <section className="ps-stack" data-gap="16" aria-labelledby="ps-history-count">
      <p id="ps-history-count" className="ps-support" role="status">
        {total === 1 ? "1 opération" : `${total.toLocaleString("fr-FR")} opérations`}{rows.length < total ? `, ${rows.length.toLocaleString("fr-FR")} affichées` : ""}
      </p>
      <TransferDetailsNotice lookup={transfers} rows={rows} />
      {groupByDay(rows).map((g) => (
        <section key={g.day} className="ps-ledger" aria-label={dayHeading(g.day, today)}>
          <h2 className="ps-label ps-day">{dayHeading(g.day, today)}</h2>
          <ul className="ps-card ps-rows ps-ops">
            {g.rows.map((op) => <OperationRow key={op.id} op={op} transfer={op.transferId ? transfers.detail(op.transferId) : undefined} withAccount={!filter.accountId} />)}
          </ul>
        </section>
      ))}
      {history.isFetchNextPageError ? <ErrorBanner error={history.error} onRetry={() => void history.fetchNextPage()} /> : null}
      {history.hasNextPage ? (
        <button type="button" className="ps-button" data-variant="quiet" disabled={history.isFetchingNextPage} aria-busy={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>
          {history.isFetchingNextPage ? "Chargement…" : "Voir plus"}
        </button>
      ) : null}
    </section>
  );
}

/**
 * Category and period come from the analysis (P3.5): « voir les opérations » of a category or of a day. They are shown,
 * and each can be removed; there is no picker for them here (the analysis is where they are chosen).
 */
function AnalysisFilters({ filter, onClear }: { filter: HistoryFilter; onClear: (patch: Partial<HistoryFilter>) => void }) {
  const categories = useCategories();
  if (!filter.category && !filter.from && !filter.to) return null;
  const categoryName = filter.category === "none" ? "Sans catégorie"
    : categories.data?.find((c) => c.id === filter.category)?.name ?? (categories.isPending ? "…" : "Catégorie archivée ou inconnue");
  const period = filter.from && filter.to && filter.from === filter.to ? longDate(filter.from)
    : filter.from && filter.to ? `du ${shortDate(filter.from)} au ${shortDate(filter.to)}`
      : filter.from ? `depuis le ${shortDate(filter.from)}` : `jusqu'au ${shortDate(filter.to!)}`;
  return (
    <ul className="ps-chips" aria-label="Filtres venus de l'analyse">
      {filter.category ? (
        <li><button type="button" className="ps-chip" onClick={() => onClear({ category: null })}>
          Catégorie : {categoryName}<X aria-hidden size={16} /><span className="sr-only"> (retirer ce filtre)</span>
        </button></li>
      ) : null}
      {filter.from || filter.to ? (
        <li><button type="button" className="ps-chip" onClick={() => onClear({ from: null, to: null })}>
          Période : {period}<X aria-hidden size={16} /><span className="sr-only"> (retirer ce filtre)</span>
        </button></li>
      ) : null}
    </ul>
  );
}

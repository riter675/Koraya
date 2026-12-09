"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { AuditEventTimeline } from "@/components/finance/AuditEventTimeline";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/DataTable";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { Pagination } from "@/components/ui/Pagination";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { AUDIT_OUTCOME } from "@/lib/formatting/status";
import { useUrlState } from "@/lib/useUrlState";

const FILTERS = ["actorUserId", "action", "objectType", "objectId", "outcome", "from", "to"] as const;

/** Day bounds of the filter, sent as instants (the API filters on occurredAt). */
const startOf = (d: string) => (d ? `${d}T00:00:00Z` : undefined);
const endOf = (d: string) => (d ? `${d}T23:59:59.999Z` : undefined);

export function AuditPage() {
  const { orgId, permissions } = useOrganization();
  const { state, set, page } = useUrlState(FILTERS);
  const [draft, setDraft] = useState({ action: state.action, objectType: state.objectType, objectId: state.objectId });
  const members = useQuery({
    queryKey: keys.scoped(orgId, "members"),
    enabled: permissions.has("MEMBER_READ"),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{id}/members", { params: { path: { id: orgId } } })),
  });
  const q = useQuery({
    queryKey: keys.scoped(orgId, "audit", state, page),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/audit/events", { params: { path: { orgId }, query: {
      actorUserId: state.actorUserId || undefined, action: state.action || undefined, objectType: state.objectType || undefined,
      objectId: state.objectId || undefined, outcome: state.outcome || undefined, from: startOf(state.from), to: endOf(state.to), page, size: 50,
    } } })),
    placeholderData: (p) => p,
  });
  const people = new Map((members.data ?? []).map((m) => [m.userId!, `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim() || m.email!]));
  return (
    <>
      <ArchitecturalSectionHeader index="G1" eyebrow="Gouvernance" title="Journal d'audit"
        description="Trace en ajout seul des actions effectuées dans l'organisation : qui, quoi, quand, avec quel résultat. L'application ne peut ni modifier ni supprimer un événement, et la consultation du journal est elle-même journalisée." />
      <form className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => { e.preventDefault(); set({ action: draft.action.trim(), objectType: draft.objectType.trim(), objectId: draft.objectId.trim() }); }}>
        <SelectField label="Auteur" value={state.actorUserId} onChange={(e) => set({ actorUserId: e.target.value })}>
          <option value="">Tous</option>
          {(members.data ?? []).map((m) => <option key={m.userId} value={m.userId}>{people.get(m.userId!)}</option>)}
        </SelectField>
        <SelectField label="Résultat" value={state.outcome} onChange={(e) => set({ outcome: e.target.value })}>
          <option value="">Tous</option>
          {Object.entries(AUDIT_OUTCOME).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </SelectField>
        <TextField label="Du" type="date" value={state.from} max={state.to || undefined} onChange={(e) => set({ from: e.target.value })} />
        <TextField label="Au" type="date" value={state.to} min={state.from || undefined} onChange={(e) => set({ to: e.target.value })} />
        <TextField label="Action exacte" mono placeholder="expense.approved" value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value })} />
        <TextField label="Type d'objet" mono placeholder="expense" value={draft.objectType} onChange={(e) => setDraft({ ...draft, objectType: e.target.value })} />
        <TextField label="Identifiant d'objet" mono value={draft.objectId} onChange={(e) => setDraft({ ...draft, objectId: e.target.value })} />
        <div className="flex items-end gap-2">
          <Button type="submit" variant="secondary">Filtrer</Button>
          <Button variant="ghost" onClick={() => { setDraft({ action: "", objectType: "", objectId: "" }); set(Object.fromEntries(FILTERS.map((k) => [k, null]))); }}>Réinitialiser</Button>
        </div>
      </form>
      <Panel className="p-5">
        {q.isPending ? <TableSkeleton /> : q.isError ? <ErrorPanel error={q.error} onRetry={() => void q.refetch()} /> : (
          <>
            <AuditEventTimeline events={q.data.items ?? []} actorName={(id) => people.get(id)} />
            <Pagination page={q.data.page ?? 0} totalPages={q.data.totalPages ?? 0} totalItems={q.data.totalItems ?? 0} size={q.data.size ?? 50} onPage={(p) => set({ page: p })} />
          </>
        )}
      </Panel>
    </>
  );
}

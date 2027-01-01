"use client";
import { useMemberNames } from "./useMemberNames";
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
import { AUDIT_GROUPS, auditActionLabel, OBJECT_TYPES } from "@/lib/formatting/audit";
import { AUDIT_OUTCOME } from "@/lib/formatting/status";
import { Filters } from "@/components/ui/Filters";
import { useUrlState } from "@/lib/useUrlState";

const FILTERS = ["actorUserId", "action", "objectType", "objectId", "outcome", "from", "to"] as const;

/** Day bounds of the filter, sent as instants (the API filters on occurredAt). */
const startOf = (d: string) => (d ? `${d}T00:00:00Z` : undefined);
const endOf = (d: string) => (d ? `${d}T23:59:59.999Z` : undefined);

export function AuditPage() {
  const { orgId } = useOrganization();
  const { state, set, page } = useUrlState(FILTERS);
  const [objectId, setObjectId] = useState(state.objectId);
  const [knownId, setKnownId] = useState(state.objectId);
  if (knownId !== state.objectId) { setKnownId(state.objectId); setObjectId(state.objectId); }
  const active = FILTERS.filter((k) => state[k] !== "").length;
  const { members, names: people } = useMemberNames(orgId);
  const q = useQuery({
    queryKey: keys.scoped(orgId, "audit", state, page),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/audit/events", { params: { path: { orgId }, query: {
      actorUserId: state.actorUserId || undefined, action: state.action || undefined, objectType: state.objectType || undefined,
      objectId: state.objectId || undefined, outcome: state.outcome || undefined, from: startOf(state.from), to: endOf(state.to), page, size: 50,
    } } })),
    placeholderData: (p) => p,
  });
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Gouvernance" title="Journal d'audit"
        description="Trace en ajout seul des actions effectuées dans l'organisation : qui, quoi, quand, avec quel résultat. L'application ne peut ni modifier ni supprimer un événement, et la consultation du journal est elle-même journalisée." />
      <Filters active={active} onReset={() => { setObjectId(""); set(Object.fromEntries(FILTERS.map((k) => [k, null]))); }}><form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => { e.preventDefault(); set({ objectId: objectId.trim() }); }}>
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
        <SelectField label="Action" value={state.action} onChange={(e) => set({ action: e.target.value })}>
          <option value="">Toutes</option>
          {state.action && auditActionLabel(state.action) === state.action ? <option value={state.action}>{state.action}</option> : null}
          {AUDIT_GROUPS.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {Object.entries(g.actions).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </optgroup>
          ))}
        </SelectField>
        <SelectField label="Élément concerné" value={state.objectType} onChange={(e) => set({ objectType: e.target.value })}>
          <option value="">Tous</option>
          {Object.entries(OBJECT_TYPES).sort((x, y) => x[1].localeCompare(y[1], "fr")).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </SelectField>
        <TextField label="Identifiant de l'élément" mono value={objectId} onChange={(e) => setObjectId(e.target.value)}
          hint="Pour suivre un élément précis : copiez son identifiant depuis un événement." />
        <div className="flex items-end gap-2">
          <Button type="submit" variant="secondary">Filtrer</Button>
        </div>
      </form></Filters>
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

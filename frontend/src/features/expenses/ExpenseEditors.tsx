"use client";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { ExpenseForm } from "./ExpenseForm";

export function NewExpense() {
  const { orgId, currency } = useOrganization();
  return (
    <>
      <ArchitecturalSectionHeader index="E1" eyebrow="Dépenses" title="Nouvelle dépense" description="La dépense est créée en brouillon ; soumettez-la ensuite pour approbation." />
      <ExpenseForm orgId={orgId} defaultCurrency={currency} />
    </>
  );
}

export function EditExpense() {
  const { expenseId } = useParams<{ expenseId: string }>();
  const { orgId, currency } = useOrganization();
  const q = useQuery({
    queryKey: keys.scoped(orgId, "expenses", "detail", expenseId),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/expenses/{id}", { params: { path: { orgId, id: expenseId } } })),
  });
  if (q.isPending) return <TableSkeleton />;
  if (q.isError) return <ErrorPanel error={q.error} />;
  return (
    <>
      <ArchitecturalSectionHeader index="E1" eyebrow="Dépenses" title="Modifier le brouillon" />
      {q.data.status === "DRAFT" ? <ExpenseForm orgId={orgId} defaultCurrency={currency} expense={q.data} /> : <p className="text-sm text-muted">Seuls les brouillons peuvent être modifiés.</p>}
    </>
  );
}

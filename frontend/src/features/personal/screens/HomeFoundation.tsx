"use client";
import { AnimatedMoney } from "@/components/personal/AnimatedMoney";
import { EmptyState, ErrorBanner, Skeleton } from "@/components/personal/States";
import { useBalances, useFiguresSettling, usePendingOperations } from "../data";
import { formatPersonalMoney } from "../money";
import { useOpenSpace } from "../space";

/**
 * Home foundation: the backend's estimated balance, pending saves and states.
 * The full home (pockets, « À la une ») is lot P3.2.
 */
export function HomeFoundation() {
  // The layout shows the arrival flow while there is no space or no account: here the space is always open.
  return <OpenHome currency={useOpenSpace().defaultCurrency} />;
}

function OpenHome({ currency }: { currency: string }) {
  const balances = useBalances();
  const settling = useFiguresSettling();
  const pending = usePendingOperations();
  if (balances.isPending) {
    return <div className="ps-stack" data-gap="12" aria-busy="true"><Skeleton shape="label" /><Skeleton shape="figure" /><Skeleton shape="block" /></div>;
  }
  if (balances.isError) return <ErrorBanner error={balances.error} onRetry={() => void balances.refetch()} />;
  const total = balances.data.totals?.find((t) => t.currency === currency);
  const known = total && (total.accountsWithEstimate ?? 0) > 0;
  return (
    <div className="ps-stack" data-gap="24">
      <section aria-labelledby="ps-hero">
        <p id="ps-hero" className="ps-label">Estimé · {currency === "XOF" ? "FCFA" : currency}</p>
        {known ? (
          <AnimatedMoney amountMinor={total.estimatedBalanceMinor ?? 0} currency={currency} className="ps-display" />
        ) : (
          <p className="ps-heading">Aucun solde déclaré</p>
        )}
        <p className="ps-support" aria-live="polite">
          {settling ? "Mise à jour…" : known ? `Déclarations et opérations de ${total.accountsWithEstimate} compte(s), jamais un solde bancaire vérifié.` : "Déclarez le solde d'un compte pour voir une estimation."}
        </p>
      </section>
      {pending.length > 0 ? (
        <section aria-label="Enregistrements en cours" className="ps-card ps-rows">
          {pending.map((op) => (
            <div key={op.idempotencyKey} className="ps-pending ps-row">
              <span>{op.description} · en cours</span>
              <span>{formatPersonalMoney(op.amountMinor, op.currency, { signed: true })}</span>
            </div>
          ))}
        </section>
      ) : null}
      {(balances.data.accounts?.length ?? 0) === 0 ? (
        <EmptyState title="Aucun compte" text="Vos espèces, votre mobile money et votre banque apparaîtront ici." />
      ) : null}
    </div>
  );
}

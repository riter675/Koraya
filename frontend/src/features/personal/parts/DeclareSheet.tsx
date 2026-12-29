"use client";
import { BottomSheet } from "@/components/personal/BottomSheet";
import { usePersonalToast } from "@/components/personal/PersonalToast";
import { useDeclareBalanceForm } from "../declare-form";
import { useDeclareBalance, useWithdrawDeclaration, type AccountBalance } from "../data";
import { formatPersonalMoney } from "../money";

/**
 * Declare a balance for one account (F-Declare). Before saving, the backend's estimate is shown next to what was typed,
 * without computing any difference: the estimate will restart from the declaration. « Annuler » in the toast withdraws
 * the declaration just made (a real backend action, D1).
 */
export function DeclareSheet({ account, open, onClose }: { account: AccountBalance; open: boolean; onClose: () => void }) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Déclarer un solde" detent="large">
      {open ? <DeclareBody account={account} onDone={onClose} /> : null}
    </BottomSheet>
  );
}

function DeclareBody({ account, onDone }: { account: AccountBalance; onDone: () => void }) {
  const currency = account.currency ?? "XOF";
  const declare = useDeclareBalance();
  const withdraw = useWithdrawDeclaration();
  const notify = usePersonalToast();
  const form = useDeclareBalanceForm({
    currency,
    submit: (intent) => declare.mutateAsync({ accountId: account.accountId!, ...intent }),
    onSaved: (declared) => {
      notify({
        text: `Solde déclaré : ${formatPersonalMoney(declared.balanceMinor ?? 0, declared.currency ?? currency)}`,
        action: declared.id ? {
          label: "Annuler",
          run: () => withdraw.mutateAsync(declared.id!).then(
            () => notify({ text: "Déclaration retirée" }),
            () => notify({ text: "Le retrait a échoué : retirez-la depuis l'onglet Déclarations." }),
          ),
        } : undefined,
      });
      onDone();
    },
  });
  const estimated = account.basis === "DECLARED_PLUS_FLOWS" && account.estimatedBalanceMinor != null;
  return (
    <div className="ps-stack" data-gap="16">
      <p className="ps-label">{account.accountName} · {currency === "XOF" ? "FCFA" : currency}</p>
      <p className="ps-voice">Combien avez-vous, en ce moment ?</p>
      {form.fields}
      {estimated && form.asOf === form.today ? (
        <dl className="ps-card ps-rows ps-compare">
          <div className="ps-row"><dt className="ps-muted">Estimé aujourd&apos;hui</dt><dd>{formatPersonalMoney(account.estimatedBalanceMinor!, currency)}</dd></div>
          <div className="ps-row"><dt className="ps-muted">Votre déclaration</dt><dd>{formatPersonalMoney(form.typedMinor, currency)}</dd></div>
        </dl>
      ) : null}
      <p className="ps-caption ps-muted">
        L&apos;estimation repartira de votre déclaration. Si elle diffère, ce n&apos;est pas une dépense inventée : ajoutez
        l&apos;opération oubliée si vous la retrouvez. L&apos;ancienne déclaration reste dans l&apos;historique.
      </p>
      {form.error}
      {form.saveButton("Déclarer ce solde")}
    </div>
  );
}

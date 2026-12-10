import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { newIdempotencyKey, useCreateExpense, useCurrentOrg, useExpenseCategories } from "@/api/queries";
import { isApiError } from "@/lib/errors/api-error";
import { frenchDay, localIsoDay, parseFrenchDate } from "@/lib/formatting/input";
import { MoneyParseError, parseMoney } from "@/lib/formatting/money";
import { Chips } from "@/ui/Chips";
import { Button, ErrorNotice, Field, Screen, Text } from "@/ui/components";
import { space } from "@/ui/theme";

const COMMON = ["XOF", "XAF", "EUR", "USD", "GHS", "NGN"];

export default function NewExpense() {
  const { orgId, org } = useCurrentOrg();
  const categories = useExpenseCategories(orgId);
  const create = useCreateExpense(orgId);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const [v, setV] = useState({
    description: "", amount: "", currency: org?.defaultCurrency ?? "XOF", date: frenchDay(today), categoryId: "", invoiceReference: "",
  });
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  // Same values → same key (a retry after a lost response is deduplicated); changed values → new key.
  const key = useRef(newIdempotencyKey());
  useEffect(() => { key.current = newIdempotencyKey(); }, [v]);
  const set = (k: keyof typeof v) => (text: string) => setV((p) => ({ ...p, [k]: text }));

  const currencies = Array.from(new Set([org?.defaultCurrency ?? "XOF", ...COMMON]));

  async function save() {
    const fe: Record<string, string> = {};
    let minor: bigint | null = null;
    try {
      minor = parseMoney(v.amount, v.currency);
      if (minor <= 0n) fe.amount = "Le montant doit être positif.";
    } catch (x) { fe.amount = x instanceof MoneyParseError ? x.message : "Montant invalide"; }
    if (!v.description.trim()) fe.description = "Description requise.";
    const iso = parseFrenchDate(v.date);
    if (!iso) fe.date = "Date invalide (JJ/MM/AAAA).";
    else if (iso > localIsoDay(today)) fe.date = "La date ne peut pas être dans le futur.";
    setFieldErr(fe);
    if (Object.keys(fe).length || minor === null || !iso) return;
    try {
      const created = await create.mutateAsync({
        idempotencyKey: key.current,
        v: { description: v.description.trim(), amountMinor: minor, currency: v.currency, expenseDate: iso,
          categoryId: v.categoryId || null, invoiceReference: v.invoiceReference.trim() || null },
      });
      router.replace({ pathname: "/expenses/[id]", params: { id: created.id!, created: "1" } });
    } catch (x) {
      if (isApiError(x) && Object.keys(x.fieldErrors).length) setFieldErr(x.fieldErrors);
      if (isApiError(x) && (x.code === "INVALID_AMOUNT_PRECISION" || x.code === "INVALID_AMOUNT")) setFieldErr((f) => ({ ...f, amount: "Montant invalide pour cette devise." }));
      if (isApiError(x) && x.code === "INVALID_DATE") setFieldErr((f) => ({ ...f, date: "Date refusée (future ou de plus de 10 ans)." }));
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Screen edges={["left", "right", "bottom"]}>
        <Text variant="caption" style={{ fontSize: 15 }}>
          La dépense est créée en brouillon. Vous pourrez ensuite photographier le justificatif puis la soumettre.
        </Text>
        {create.error && !Object.keys(fieldErr).length ? <ErrorNotice error={create.error} /> : null}
        <Field label="Description" required value={v.description} onChangeText={set("description")} error={fieldErr.description}
          placeholder="Ex. : carburant véhicule de livraison" maxLength={500} />
        <View style={{ gap: space.sm }}>
          <Field label="Montant" required value={v.amount} onChangeText={set("amount")} error={fieldErr.amount}
            keyboardType="decimal-pad" placeholder="0" style={{ fontSize: 20 }} />
          <Chips value={v.currency} onChange={set("currency")} options={currencies.map((c) => ({ value: c, label: c }))} />
        </View>
        <View style={{ gap: space.sm }}>
          <Field label="Date de la dépense" required value={v.date} onChangeText={set("date")} error={fieldErr.date}
            keyboardType="numbers-and-punctuation" placeholder="JJ/MM/AAAA" maxLength={10} />
          <Chips value={v.date} onChange={set("date")}
            options={[{ value: frenchDay(today), label: "Aujourd'hui" }, { value: frenchDay(yesterday), label: "Hier" }]} />
        </View>
        {(categories.data ?? []).length > 0 ? (
          <View style={{ gap: space.sm }}>
            <Text variant="label">Catégorie</Text>
            <Chips value={v.categoryId} onChange={set("categoryId")}
              options={[{ value: "", label: "Aucune" }, ...(categories.data ?? []).map((c) => ({ value: c.id!, label: c.name ?? "" }))]} />
          </View>
        ) : null}
        <Field label="Référence de facture" value={v.invoiceReference} onChangeText={set("invoiceReference")}
          autoCapitalize="characters" autoCorrect={false} maxLength={100} hint="Facultatif" />
        <Button title="Créer le brouillon" onPress={save} loading={create.isPending} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

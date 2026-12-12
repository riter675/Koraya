import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { useCurrentOrg, useTransaction } from "@/api/queries";
import { formatDate } from "@/lib/formatting/dates";
import { Amount, Badge, Card, ErrorNotice, Loading, Screen, Text, WebLink } from "@/ui/components";
import { colors, space } from "@/ui/theme";

export default function TransactionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { orgId } = useCurrentOrg();
  const tx = useTransaction(orgId, id);
  if (tx.isPending) return <Screen edges={["left", "right"]}><Loading /></Screen>;
  if (tx.error) return <Screen edges={["left", "right"]}><ErrorNotice error={tx.error} onRetry={() => tx.refetch()} /></Screen>;
  const t = tx.data.transaction ?? {};
  const credit = t.direction === "CREDIT";

  return (
    <Screen edges={["left", "right", "bottom"]}>
      <View style={{ gap: space.sm }}>
        <Text variant="eyebrow">{credit ? "Entrée" : "Sortie"}</Text>
        <Amount minor={t.amountMinor ?? 0} currency={t.currency ?? "XOF"} signed variant="display"
          style={{ color: credit ? colors.success : colors.ink }} />
        <Text style={{ fontSize: 17 }}>{t.description}</Text>
        <Badge info={t.reconciled ? { label: "Rapprochée", tone: "success" } : { label: "Non rapprochée", tone: "neutral" }} />
      </View>
      <Card>
        <Row label="Date d'opération" value={formatDate(t.bookingDate)} />
        <Row label="Date de valeur" value={formatDate(t.valueDate)} />
        <Row label="Compte" value={t.accountName} />
        <Row label="Catégorie" value={t.categoryName ?? "Non catégorisée"} />
        <Row label="Référence interne" value={t.internalReference} />
        <Row label="Référence bancaire" value={t.externalRef} />
        <Row label="Type" value={t.transactionType} />
      </Card>
      <Text variant="caption">Catégoriser, commenter ou rapprocher cette transaction se fait dans l’espace web.</Text>
      <WebLink path={`/app/${orgId}/transactions`} title="Ouvrir les transactions" kind="secondary" />
    </Screen>
  );
}

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.lg, paddingVertical: 6 }}>
      <Text variant="caption" style={{ fontSize: 14 }}>{label}</Text>
      <Text style={{ fontSize: 14, flexShrink: 1, textAlign: "right" }} selectable>{value || "Non renseigné"}</Text>
    </View>
  );
}

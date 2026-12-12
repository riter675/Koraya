import { router } from "expo-router";
import { ArrowLeftRight, ChevronDown, Plus } from "lucide-react-native";
import { Fragment } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { monthToDate, useCurrentOrg, useExpenses, useFlowSummary, useTransactions } from "@/api/queries";
import { Amount, Button, Empty, ErrorNotice, Loading, Signature, Text, WebLink } from "@/ui/components";
import { Divider, ExpenseRow, TransactionRow } from "@/ui/rows";
import { colors, fonts, space } from "@/ui/theme";

export default function Home() {
  const insets = useSafeAreaInsets();
  const { orgId, org, can } = useCurrentOrg();
  const period = monthToDate();
  const summary = useFlowSummary(orgId, period.from, period.to);
  const approver = can("EXPENSE_APPROVE");
  const pending = useExpenses(orgId, approver ? { status: "SUBMITTED", size: 5 } : { mine: true, status: "DRAFT", size: 5 });
  const recent = useTransactions(orgId, { size: 5 });
  const refreshing = summary.isRefetching || pending.isRefetching || recent.isRefetching;
  const refresh = () => { summary.refetch(); pending.refetch(); recent.refetch(); };
  const month = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(new Date());

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={{ paddingTop: insets.top + space.md, paddingHorizontal: space.xl, paddingBottom: space.xxl, gap: space.xl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.forest} />}>
      {/* Statement head, as on the web: who, which month, the net flow as the headline figure. */}
      <View style={{ gap: space.md, paddingBottom: space.lg, borderBottomWidth: 1, borderBottomColor: colors.rule }}>
        <Pressable onPress={() => router.push("/organizations")} accessibilityRole="button" accessibilityLabel="Changer d'organisation"
          style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 44 }}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 16 }} numberOfLines={1}>{org?.tradeName || org?.legalName || " "}</Text>
          <ChevronDown size={18} color={colors.muted} />
        </Pressable>
        <Text variant="eyebrow">Flux importés · {month}</Text>
        {summary.isPending ? <Loading /> : summary.error ? <ErrorNotice error={summary.error} onRetry={() => summary.refetch()} /> :
          (summary.data.byCurrency ?? []).length === 0 ? (
            <Text variant="caption">Aucune opération importée ce mois-ci.</Text>
          ) : (summary.data.byCurrency ?? []).map((c) => {
            // debitsMinor is negative (sum of debit lines): compared as a magnitude, shown under its label like the web.
            const inflow = Number(c.creditsMinor ?? 0), outflow = Math.abs(Number(c.debitsMinor ?? 0));
            const max = Math.max(inflow, outflow, 1);
            return (
              <View key={c.currency} style={{ gap: space.md }}>
                <View>
                  <Text variant="caption">Flux net · {c.currency}</Text>
                  <Amount minor={c.netFlowMinor ?? 0} currency={c.currency!} signed variant="figure" />
                </View>
                <Flow label="Entrées" minor={c.creditsMinor ?? 0} currency={c.currency!} share={inflow / max} color={colors.chartIn} />
                <Flow label="Sorties" minor={-(c.debitsMinor ?? 0)} currency={c.currency!} share={outflow / max} color={colors.chartOut} />
              </View>
            );
          })}
        <Text variant="caption" style={{ fontSize: 12 }}>Relevés importés uniquement. Ce n’est pas un solde bancaire vérifié.</Text>
      </View>

      {can("EXPENSE_CREATE") ? <Button title="Nouvelle dépense" icon={Plus} onPress={() => router.push("/expenses/new")} /> : null}

      <View>
        <Text variant="section" accessibilityRole="header">{approver ? "À approuver" : "Mes brouillons"}</Text>
        <Signature style={{ marginTop: space.sm }} />
        {pending.isPending ? <Loading /> : pending.error ? <ErrorNotice error={pending.error} onRetry={() => pending.refetch()} /> :
          (pending.data.items ?? []).length === 0 ? (
            <Text variant="caption" style={{ paddingVertical: space.md }}>{approver ? "Aucune dépense n'attend votre décision." : "Aucun brouillon en cours."}</Text>
          ) : (pending.data.items ?? []).map((e, i) => (
            <Fragment key={e.id}>{i > 0 ? <Divider /> : null}<ExpenseRow e={e} /></Fragment>
          ))}
      </View>

      <View>
        <Text variant="section" accessibilityRole="header">Dernières transactions</Text>
        <Signature style={{ marginTop: space.sm }} />
        {recent.isPending ? <Loading /> : recent.error ? <ErrorNotice error={recent.error} onRetry={() => recent.refetch()} /> :
          (recent.data.items ?? []).length === 0 ? (
            <Empty icon={ArrowLeftRight} title="Aucune transaction" text="Importez un relevé bancaire depuis l’espace web pour voir vos opérations ici."
              action={<WebLink path={`/app/${orgId}/imports/new`} title="Importer un relevé" />} />
          ) : (recent.data.items ?? []).map((t, i) => (
            <Fragment key={t.id}>{i > 0 ? <Divider /> : null}<TransactionRow t={t} /></Fragment>
          ))}
      </View>
    </ScrollView>
  );
}

/** One side of the month: label, a rule proportional to the larger side, the amount. */
function Flow({ label, minor, currency, share, color }: { label: string; minor: number; currency: string; share: number; color: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }} accessible accessibilityLabel={label}>
      <Text variant="caption" style={{ width: 64 }}>{label}</Text>
      <View style={{ flex: 1, height: 8, backgroundColor: colors.line }} importantForAccessibility="no-hide-descendants">
        <View style={{ width: `${Math.round(share * 100)}%`, height: "100%", backgroundColor: color }} />
      </View>
      <Amount minor={minor} currency={currency} variant="label" style={{ fontFamily: fonts.medium }} />
    </View>
  );
}

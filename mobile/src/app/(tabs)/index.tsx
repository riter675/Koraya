import { router } from "expo-router";
import { ArrowLeftRight, ChevronDown, Plus } from "lucide-react-native";
import { Fragment } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { monthToDate, useCurrentOrg, useExpenses, useFlowSummary, useTransactions } from "@/api/queries";
import { Amount, Button, Card, Empty, ErrorNotice, Loading, Signature, Text, WebLink } from "@/ui/components";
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
    <ScrollView style={{ flex: 1, backgroundColor: colors.canvas }} contentContainerStyle={{ paddingBottom: space.xxl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.forest} />}>
      <View style={{ backgroundColor: colors.navy, paddingTop: insets.top + space.lg, paddingHorizontal: space.xl, paddingBottom: space.xxl + space.lg, gap: space.md }}>
        <Pressable onPress={() => router.push("/organizations")} accessibilityRole="button" accessibilityLabel="Changer d'organisation"
          style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 44 }}>
          <Text style={{ fontFamily: fonts.semibold, color: colors.ivory, fontSize: 16 }} numberOfLines={1}>{org?.tradeName || org?.legalName || " "}</Text>
          <ChevronDown size={18} color={colors.gold} />
        </Pressable>
        <Text style={{ fontFamily: fonts.bold, fontSize: 11, letterSpacing: 2, color: colors.gold, textTransform: "uppercase" }}>Flux de {month}</Text>
        {summary.isPending ? <Loading /> : summary.error ? <ErrorNotice error={summary.error} onRetry={() => summary.refetch()} /> :
          (summary.data.byCurrency ?? []).length === 0 ? (
            <Text style={{ color: colors.mist }}>Aucune opération ce mois-ci.</Text>
          ) : (summary.data.byCurrency ?? []).map((c) => (
            <View key={c.currency} style={{ gap: space.md }}>
              <View>
                <Text style={{ color: colors.mist, fontSize: 13 }}>Solde net</Text>
                <Amount minor={c.netFlowMinor ?? 0} currency={c.currency!} signed variant="display"
                  style={{ color: colors.ivory, fontFamily: fonts.bold, letterSpacing: -0.5 }} />
              </View>
              <View style={{ flexDirection: "row", gap: space.xl }}>
                <Flow label="Entrées" minor={c.creditsMinor ?? 0} currency={c.currency!} />
                {/* debitsMinor is negative (sum of debit lines): shown as a magnitude under its label, like the web. */}
                <Flow label="Sorties" minor={-(c.debitsMinor ?? 0)} currency={c.currency!} />
              </View>
            </View>
          ))}
      </View>

      <View style={{ paddingHorizontal: space.xl, marginTop: -space.xl, gap: space.lg }}>
        {can("EXPENSE_CREATE") ? <Button title="Nouvelle dépense" icon={Plus} onPress={() => router.push("/expenses/new")} /> : null}

        <Card>
          <Text variant="heading">{approver ? "À approuver" : "Mes brouillons"}</Text>
          <Signature style={{ marginVertical: 2 }} />
          {pending.isPending ? <Loading /> : pending.error ? <ErrorNotice error={pending.error} onRetry={() => pending.refetch()} /> :
            (pending.data.items ?? []).length === 0 ? (
              <Text variant="caption">{approver ? "Aucune dépense n'attend votre décision." : "Aucun brouillon en cours."}</Text>
            ) : (pending.data.items ?? []).map((e, i) => (
              <Fragment key={e.id}>{i > 0 ? <Divider /> : null}<ExpenseRow e={e} /></Fragment>
            ))}
        </Card>

        <Card>
          <Text variant="heading">Dernières transactions</Text>
          <Signature style={{ marginVertical: 2 }} />
          {recent.isPending ? <Loading /> : recent.error ? <ErrorNotice error={recent.error} onRetry={() => recent.refetch()} /> :
            (recent.data.items ?? []).length === 0 ? (
              <Empty icon={ArrowLeftRight} title="Aucune transaction" text="Importez un relevé bancaire depuis l’espace web pour voir vos opérations ici."
                action={<WebLink path={`/app/${orgId}/imports/new`} title="Importer un relevé" />} />
            ) : (recent.data.items ?? []).map((t, i) => (
              <Fragment key={t.id}>{i > 0 ? <Divider /> : null}<TransactionRow t={t} /></Fragment>
            ))}
        </Card>
      </View>
    </ScrollView>
  );
}

function Flow({ label, minor, currency }: { label: string; minor: number; currency: string }) {
  return (
    <View>
      <Text style={{ color: colors.mist, fontSize: 13 }}>{label}</Text>
      <Amount minor={minor} currency={currency} variant="label" style={{ color: colors.ivory, fontSize: 16 }} />
    </View>
  );
}

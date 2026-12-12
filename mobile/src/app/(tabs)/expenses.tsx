import { router } from "expo-router";
import { Plus, Receipt } from "lucide-react-native";
import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useCurrentOrg, useExpenses, type ExpenseStatus } from "@/api/queries";
import { Chips } from "@/ui/Chips";
import { Button, Empty, ErrorNotice, Loading, Text } from "@/ui/components";
import { Divider, ExpenseRow } from "@/ui/rows";
import { colors, space } from "@/ui/theme";

type Filter = "MINE" | "TO_APPROVE" | "ALL";

export default function Expenses() {
  const { orgId, can } = useCurrentOrg();
  const approver = can("EXPENSE_APPROVE");
  const [filter, setFilter] = useState<Filter>(approver ? "TO_APPROVE" : "MINE");
  const query: { status?: ExpenseStatus; mine?: boolean } =
    filter === "MINE" ? { mine: true } : filter === "TO_APPROVE" ? { status: "SUBMITTED" } : {};
  const list = useExpenses(orgId, { ...query, size: 100 });

  const options: { value: Filter; label: string }[] = [
    { value: "MINE", label: "Les miennes" },
    ...(approver ? [{ value: "TO_APPROVE" as const, label: "À approuver" }] : []),
    { value: "ALL", label: "Toutes" },
  ];

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg, gap: space.md }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: colors.rule }}>
          <Text variant="title" accessibilityRole="header">Dépenses</Text>
          {can("EXPENSE_CREATE") ? <Button title="Nouvelle" icon={Plus} onPress={() => router.push("/expenses/new")} style={{ minHeight: 44 }} /> : null}
        </View>
        <Chips value={filter} onChange={setFilter} options={options} />
      </View>
      {list.isPending ? <Loading /> : list.error ? <View style={{ padding: space.xl }}><ErrorNotice error={list.error} onRetry={() => list.refetch()} /></View> : (
        <FlatList data={list.data.items ?? []} keyExtractor={(e) => e.id!} renderItem={({ item }) => <ExpenseRow e={item} />}
          ItemSeparatorComponent={Divider} contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: space.xxl }}
          refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { list.refetch(); }} tintColor={colors.forest} />}
          ListEmptyComponent={<Empty icon={Receipt} title="Aucune dépense"
            text={filter === "TO_APPROVE" ? "Aucune dépense n'attend votre décision." : "Saisissez une dépense et joignez la photo du justificatif."} />} />
      )}
    </SafeAreaView>
  );
}

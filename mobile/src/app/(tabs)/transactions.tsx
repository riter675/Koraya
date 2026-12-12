import { ArrowLeftRight, Search } from "lucide-react-native";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useCurrentOrg, useTransactions } from "@/api/queries";
import { Chips } from "@/ui/Chips";
import { Empty, ErrorNotice, Loading, Text } from "@/ui/components";
import { Divider, TransactionRow } from "@/ui/rows";
import { colors, fonts, radius, space } from "@/ui/theme";

type Direction = "ALL" | "CREDIT" | "DEBIT";

export default function Transactions() {
  const { orgId } = useCurrentOrg();
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [direction, setDirection] = useState<Direction>("ALL");
  // Search as the person types, without a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), 350);
    return () => clearTimeout(t);
  }, [input]);
  const list = useTransactions(orgId, { q, direction: direction === "ALL" ? undefined : direction, size: 100 });

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg, gap: space.md }}>
        <Text variant="title" accessibilityRole="header" style={{ paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: colors.rule }}>Transactions</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, backgroundColor: colors.surface, borderWidth: 1,
          borderColor: colors.field, borderRadius: radius.md, paddingHorizontal: space.md, minHeight: 48 }}>
          <Search size={18} color={colors.muted} />
          <TextInput value={input} onChangeText={setInput} placeholder="Rechercher un libellé, une référence" placeholderTextColor={colors.field}
            accessibilityLabel="Rechercher une transaction" returnKeyType="search" autoCorrect={false}
            style={{ flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.ink, paddingVertical: 10 }} />
        </View>
        <Chips<Direction> value={direction} onChange={setDirection}
          options={[{ value: "ALL", label: "Toutes" }, { value: "CREDIT", label: "Entrées" }, { value: "DEBIT", label: "Sorties" }]} />
      </View>
      {list.isPending ? <Loading /> : list.error ? <View style={{ padding: space.xl }}><ErrorNotice error={list.error} onRetry={() => list.refetch()} /></View> : (
        <FlatList data={list.data.items ?? []} keyExtractor={(t) => t.id!} renderItem={({ item }) => <TransactionRow t={item} />}
          ItemSeparatorComponent={Divider} contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: space.xxl }}
          refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { list.refetch(); }} tintColor={colors.forest} />}
          ListHeaderComponent={(list.data.totalItems ?? 0) > (list.data.items?.length ?? 0)
            ? <Text variant="caption" style={{ paddingVertical: space.sm }}>{list.data.items?.length} plus récentes sur {list.data.totalItems}. Affinez la recherche pour trouver les autres.</Text>
            : undefined}
          ListEmptyComponent={<Empty icon={ArrowLeftRight} title="Aucune transaction" text={q ? "Aucun résultat pour cette recherche." : undefined} />} />
      )}
    </SafeAreaView>
  );
}

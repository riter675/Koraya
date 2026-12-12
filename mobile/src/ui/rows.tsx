import { router } from "expo-router";
import { ChevronRight, Paperclip } from "lucide-react-native";
import { Pressable, View } from "react-native";
import type { Expense, Transaction } from "@/api/queries";
import { formatDate } from "@/lib/formatting/dates";
import { EXPENSE_STATUS } from "@/lib/formatting/status";
import { Amount, StatusBadge, Text } from "./components";
import { colors, space } from "./theme";

const rowStyle = { flexDirection: "row" as const, alignItems: "center" as const, gap: space.md, paddingVertical: space.md, minHeight: 56 };

export function TransactionRow({ t }: { t: Transaction }) {
  const credit = t.direction === "CREDIT";
  return (
    <Pressable onPress={() => router.push({ pathname: "/transactions/[id]", params: { id: t.id! } })} accessibilityRole="button"
      style={({ pressed }) => [rowStyle, pressed && { opacity: 0.7 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={{ fontSize: 15 }}>{t.description}</Text>
        <Text variant="caption" numberOfLines={1}>{formatDate(t.bookingDate)} · {t.accountName}</Text>
      </View>
      <Amount minor={t.amountMinor ?? 0} currency={t.currency ?? "XOF"} signed variant="label"
        style={{ color: credit ? colors.success : colors.ink }} />
    </Pressable>
  );
}

export function ExpenseRow({ e }: { e: Expense }) {
  return (
    <Pressable onPress={() => router.push({ pathname: "/expenses/[id]", params: { id: e.id! } })} accessibilityRole="button"
      style={({ pressed }) => [rowStyle, pressed && { opacity: 0.7 }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text numberOfLines={1} style={{ fontSize: 15 }}>{e.description}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <StatusBadge map={EXPENSE_STATUS} value={e.status} />
          <Text variant="caption">{formatDate(e.expenseDate)}</Text>
          {(e.receiptCount ?? 0) > 0 ? <Paperclip size={14} color={colors.muted} accessibilityLabel={e.receiptCount === 1 ? "1 justificatif" : `${e.receiptCount} justificatifs`} /> : null}
        </View>
      </View>
      <Amount minor={e.amountMinor ?? 0} currency={e.currency ?? "XOF"} variant="label" />
      <ChevronRight size={18} color={colors.mist} />
    </Pressable>
  );
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: colors.line }} />;
}

import { Pressable, ScrollView } from "react-native";
import { Text } from "./components";
import { colors, fonts, space } from "./theme";

/** Single-choice filter chips (radio semantics for screen readers). */
export function Chips<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="radio" accessibilityState={{ checked: on }}
            style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", borderWidth: 1,
              borderColor: on ? colors.forest : colors.sand, backgroundColor: on ? colors.forest : colors.surface }}>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: on ? colors.ivory : colors.ink }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

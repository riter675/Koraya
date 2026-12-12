import { Eye, EyeOff, CircleAlert, ExternalLink, type LucideIcon } from "lucide-react-native";
import { useState, type ReactNode, type Ref } from "react";
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View,
  type PressableProps, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle,
} from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { formatMoney, type Minor } from "@/lib/formatting/money";
import { statusOf, type StatusInfo } from "@/lib/formatting/status";
import { isApiError } from "@/lib/errors/api-error";
import { errorMessage } from "@/lib/errors/messages";
import { openWeb } from "@/lib/web";
import { colors, figures, fonts, radius, space, toneColor } from "./theme";

// --- Text -------------------------------------------------------------------------------------

type Variant = "figure" | "display" | "title" | "section" | "heading" | "body" | "label" | "caption" | "eyebrow";
const variants: Record<Variant, TextStyle> = {
  /** Headline amounts: the serif, large, aligned figures. */
  figure: { fontFamily: fonts.display, fontSize: 44, lineHeight: 50, letterSpacing: -0.8, color: colors.ink },
  display: { fontFamily: fonts.display, fontSize: 34, lineHeight: 40, letterSpacing: -0.4, color: colors.ink },
  title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 36, letterSpacing: -0.3, color: colors.ink },
  section: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28, color: colors.ink },
  heading: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 24, color: colors.ink },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.ink },
  label: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: colors.ink },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 16, letterSpacing: 1.8, textTransform: "uppercase", color: colors.muted },
};

export function Text({ variant = "body", style, ...rest }: TextProps & { variant?: Variant }) {
  return <RNText maxFontSizeMultiplier={1.6} {...rest} style={[variants[variant], style]} />;
}

/** A ledger rule: ink under a page head, a hairline under a section (web "Registre" page and section heads). */
export function Signature({ style, strong = false }: { style?: StyleProp<ViewStyle>; strong?: boolean }) {
  return (
    <View style={[{ height: 1, backgroundColor: strong ? colors.rule : colors.line }, style]}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
  );
}

/** Page head: eyebrow, serif title, optional line under it, closed by the ink rule. */
export function PageHead({ eyebrow, title, subtitle }: { eyebrow?: string; title: string; subtitle?: string }) {
  return (
    <View style={{ gap: 4, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: colors.rule }}>
      {eyebrow ? <Text variant="eyebrow">{eyebrow}</Text> : null}
      <Text variant="title" accessibilityRole="header">{title}</Text>
      {subtitle ? <Text variant="caption">{subtitle}</Text> : null}
    </View>
  );
}

// --- Layout -----------------------------------------------------------------------------------

export function Screen({ children, scroll = true, edges = ["top", "left", "right"], refreshControl, style }: {
  children: ReactNode; scroll?: boolean; edges?: Edge[]; refreshControl?: React.ReactElement; style?: StyleProp<ViewStyle>;
}) {
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: colors.canvas }}>
      {scroll ? (
        <ScrollView contentContainerStyle={[{ padding: space.xl, gap: space.lg, paddingBottom: space.xxl * 2 }, style]}
          keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
          {children}
        </ScrollView>
      ) : <View style={[{ flex: 1, padding: space.xl, gap: space.lg }, style]}>{children}</View>}
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress, accessibilityLabel }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string;
}) {
  const base = [styles.card, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [base, pressed && { backgroundColor: colors.ivory }]}>
      {children}
    </Pressable>
  );
}

// --- Buttons ----------------------------------------------------------------------------------

type ButtonKind = "primary" | "secondary" | "ghost" | "danger" | "onDark" | "ghostOnDark";

export function Button({ title, kind = "primary", loading, disabled, icon: Icon, style, ...rest }: Omit<PressableProps, "style" | "children"> & {
  title: string; kind?: ButtonKind; loading?: boolean; icon?: LucideIcon; style?: StyleProp<ViewStyle>;
}) {
  const k = buttonKinds[kind];
  const off = disabled || loading;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!loading }} disabled={off} {...rest}
      style={({ pressed }) => [styles.button, { backgroundColor: pressed ? k.pressed : k.bg, borderColor: k.border }, off && { opacity: 0.55 }, style]}>
      {loading ? <ActivityIndicator color={k.fg} /> : Icon ? <Icon size={18} color={k.fg} strokeWidth={2} /> : null}
      <Text style={{ fontFamily: fonts.medium, fontSize: 16, color: k.fg }}>{title}</Text>
    </Pressable>
  );
}

const buttonKinds: Record<ButtonKind, { bg: string; pressed: string; fg: string; border: string }> = {
  primary: { bg: colors.forest, pressed: colors.forestHover, fg: "#FFFFFF", border: colors.forest },
  secondary: { bg: colors.surface, pressed: colors.canvas, fg: colors.navy, border: colors.field },
  ghost: { bg: "transparent", pressed: colors.ivory, fg: colors.forest, border: "transparent" },
  danger: { bg: colors.surface, pressed: "#F9EBE9", fg: colors.danger, border: "#E7C7C4" },
  onDark: { bg: colors.ivory, pressed: colors.sand, fg: colors.navy, border: colors.ivory },
  ghostOnDark: { bg: "transparent", pressed: colors.deep, fg: colors.ivory, border: colors.navyRaised },
};

// --- Fields -----------------------------------------------------------------------------------

export type InputRef = React.ComponentRef<typeof TextInput>;

export function Field({ label, error, hint, required, secret, style, inputRef, ...rest }: TextInputProps & {
  label: string; error?: string; hint?: string; required?: boolean; secret?: boolean; inputRef?: Ref<InputRef>;
}) {
    const [hidden, setHidden] = useState(true);
    const [focused, setFocused] = useState(false);
    return (
      <View style={{ gap: 6 }}>
        <Text variant="label">{label}{required ? <Text style={{ color: colors.danger }}> *</Text> : null}</Text>
        <View style={[styles.control, focused && styles.controlFocused, !!error && styles.controlError]}>
          <TextInput ref={inputRef} placeholderTextColor={colors.field} {...rest}
            accessibilityLabel={label} accessibilityHint={error ?? hint}
            secureTextEntry={secret ? hidden : rest.secureTextEntry}
            onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }}
            onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
            style={[styles.input, style]} />
          {secret ? (
            <Pressable onPress={() => setHidden((h) => !h)} hitSlop={8} accessibilityRole="button"
              accessibilityLabel={hidden ? "Afficher la saisie" : "Masquer la saisie"} style={styles.reveal}>
              {hidden ? <Eye size={20} color={colors.muted} /> : <EyeOff size={20} color={colors.muted} />}
            </Pressable>
          ) : null}
        </View>
        {error ? (
          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }} accessibilityLiveRegion="polite">
            <CircleAlert size={14} color={colors.danger} />
            <Text variant="caption" style={{ color: colors.danger, flex: 1 }}>{error}</Text>
          </View>
        ) : hint ? <Text variant="caption">{hint}</Text> : null}
      </View>
    );
}

// --- Data display -----------------------------------------------------------------------------

/** Amount in fr-FR with tabular figures. U+202F (narrow no-break space) is drawn as a regular no-break space:
 *  a narrow space is too thin to separate thousands on a phone screen. */
export function Amount({ minor, currency, signed, style, variant = "heading" }: {
  minor: Minor; currency: string; signed?: boolean; style?: StyleProp<TextStyle>; variant?: Variant;
}) {
  const text = formatMoney(minor, currency, { signed }).replace(/ /g, " ");
  return <Text variant={variant} style={[figures, style]}>{text}</Text>;
}

export function Badge({ info }: { info: StatusInfo }) {
  const t = toneColor[info.tone];
  return (
    <View style={{ alignSelf: "flex-start", backgroundColor: t.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: t.fg }}>{info.label}</Text>
    </View>
  );
}

export function StatusBadge({ map, value }: { map: Record<string, StatusInfo>; value: string | null | undefined }) {
  return <Badge info={statusOf(map, value)} />;
}

export function ErrorNotice({ error, onRetry, message: override }: { error: unknown; onRetry?: () => void; message?: string }) {
  const message = override ?? errorMessage(error);
  const traceId = isApiError(error) ? error.traceId : undefined;
  return (
    <View style={styles.notice} accessibilityRole="alert">
      <View style={{ flexDirection: "row", gap: 8 }}>
        <CircleAlert size={18} color={colors.danger} />
        <Text style={{ flex: 1, color: colors.ink }}>{message}</Text>
      </View>
      {traceId ? <Text variant="caption" selectable>Référence : {traceId}</Text> : null}
      {onRetry ? <Button kind="secondary" title="Réessayer" onPress={onRetry} /> : null}
    </View>
  );
}

export function Empty({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: "center", paddingVertical: space.xxl, gap: space.sm }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.ivory, alignItems: "center", justifyContent: "center" }}>
        <Icon size={24} color={colors.goldInk} />
      </View>
      <Text variant="heading" style={{ textAlign: "center" }}>{title}</Text>
      {text ? <Text variant="caption" style={{ textAlign: "center", maxWidth: 280 }}>{text}</Text> : null}
      {action ? <View style={{ marginTop: space.sm, alignSelf: "stretch" }}>{action}</View> : null}
    </View>
  );
}

/** A button that opens a page of the KORAYA web space in the browser (what the app deliberately leaves to the web). */
export function WebLink({ path, title, kind = "ghost", style }: { path: string; title: string; kind?: ButtonKind; style?: StyleProp<ViewStyle> }) {
  return (
    <Button title={title} kind={kind} icon={ExternalLink} style={style} accessibilityRole="link"
      accessibilityHint="Ouvre l’espace web KORAYA dans le navigateur" onPress={() => void openWeb(path)} />
  );
}

export function Loading() {
  return <View style={{ paddingVertical: space.xxl }}><ActivityIndicator color={colors.forest} accessibilityLabel="Chargement" /></View>;
}

const styles = StyleSheet.create({
  // Hairline structure, no floating shadow: panels sit on the page like a printed form.
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.lg, gap: space.sm },
  button: {
    minHeight: 52, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space.lg,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm,
  },
  control: {
    minHeight: 50, borderRadius: radius.md, borderWidth: 1, borderColor: colors.field, backgroundColor: colors.surface,
    flexDirection: "row", alignItems: "center",
  },
  controlFocused: { borderColor: colors.forest, borderWidth: 2 },
  controlError: { borderColor: colors.danger },
  input: { flex: 1, paddingHorizontal: 14, paddingVertical: 12, fontFamily: fonts.regular, fontSize: 16, color: colors.ink },
  reveal: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  notice: { backgroundColor: "#F9EBE9", borderRadius: radius.md, borderWidth: 1, borderColor: "#E7C7C4", padding: space.lg, gap: space.sm },
});

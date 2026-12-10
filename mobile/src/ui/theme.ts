import { Manrope_400Regular } from "@expo-google-fonts/manrope/400Regular";
import { Manrope_500Medium } from "@expo-google-fonts/manrope/500Medium";
import { Manrope_600SemiBold } from "@expo-google-fonts/manrope/600SemiBold";
import { Manrope_700Bold } from "@expo-google-fonts/manrope/700Bold";
import { PlayfairDisplay_600SemiBold } from "@expo-google-fonts/playfair-display/600SemiBold";
import { PlayfairDisplay_600SemiBold_Italic } from "@expo-google-fonts/playfair-display/600SemiBold_Italic";

/**
 * KORAYA tokens, identical to the web design system (frontend/src/app/globals.css, docs/frontend/DESIGN_SYSTEM.md).
 * Text colours are the contrast-checked "ink" variants: gold is decoration on light grounds, goldInk is for text.
 */
export const colors = {
  navy: "#0B1720",
  deep: "#142B37",
  navyRaised: "#18323F",
  forest: "#174B3B",
  forestHover: "#123D30",
  forestSoft: "#E4EEE8",
  gold: "#C7A46A",
  goldInk: "#7D5F2C",
  goldSoft: "#F3EAD8",
  ivory: "#F1EBDD",
  sand: "#D9CBB5",
  canvas: "#F7F3EA",
  surface: "#FFFDF8",
  ink: "#19242B",
  muted: "#5E686E",
  mist: "#A9B4B8",
  line: "#E5DCCB",
  field: "#857A68",
  success: "#1E7751",
  warning: "#876128",
  danger: "#AF4743",
  info: "#1D5F80",
} as const;

export const fonts = {
  regular: "Manrope_400Regular",
  medium: "Manrope_500Medium",
  semibold: "Manrope_600SemiBold",
  bold: "Manrope_700Bold",
  display: "PlayfairDisplay_600SemiBold",
  displayItalic: "PlayfairDisplay_600SemiBold_Italic",
} as const;

export const fontAssets = {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  PlayfairDisplay_600SemiBold,
  PlayfairDisplay_600SemiBold_Italic,
};

/** Radii from the brief: fields 10–12, buttons 10–14, cards 16–20, sheets 18–22. */
export const radius = { sm: 10, md: 12, lg: 16, xl: 20 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Tabular, lining figures for every amount (columns of numbers line up). */
export const figures = { fontVariant: ["tabular-nums", "lining-nums"] as ("tabular-nums" | "lining-nums")[] };

export const toneColor = {
  success: { fg: colors.success, bg: "#E3F0E9" },
  warning: { fg: colors.warning, bg: "#F5EBDB" },
  danger: { fg: colors.danger, bg: "#F9EBE9" },
  info: { fg: colors.info, bg: "#E1ECF2" },
  pending: { fg: colors.goldInk, bg: colors.goldSoft },
  neutral: { fg: colors.muted, bg: "#EDE7DB" },
} as const;

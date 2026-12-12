import { Archivo_400Regular } from "@expo-google-fonts/archivo/400Regular";
import { Archivo_500Medium } from "@expo-google-fonts/archivo/500Medium";
import { Archivo_600SemiBold } from "@expo-google-fonts/archivo/600SemiBold";
import { Archivo_700Bold } from "@expo-google-fonts/archivo/700Bold";
import { Newsreader_500Medium } from "@expo-google-fonts/newsreader/500Medium";
import { Newsreader_500Medium_Italic } from "@expo-google-fonts/newsreader/500Medium_Italic";

/**
 * KORAYA tokens, the "Registre" identity of the web (frontend/src/app/globals.css, Koraya Signature theme): paper
 * grounds, ink rules instead of floating cards, Newsreader for titles and headline figures, Archivo for the rest.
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
  canvas: "#F5F1E8",
  surface: "#FCFAF5",
  /** Paper of the navigation and page heads (web shell). */
  paper: "#EDE6D8",
  ink: "#19242B",
  muted: "#5E686E",
  mist: "#A9B4B8",
  line: "#DDD5C4",
  /** Ink rule under a page head (ink at ~85 %). */
  rule: "#3C464C",
  /** Validated chart pair, inflow / outflow (same as the web). */
  chartIn: "#1A73A8",
  chartOut: "#A2487F",
  field: "#857A68",
  success: "#1E7751",
  warning: "#876128",
  danger: "#AF4743",
  info: "#1D5F80",
} as const;

export const fonts = {
  regular: "Archivo_400Regular",
  medium: "Archivo_500Medium",
  semibold: "Archivo_600SemiBold",
  bold: "Archivo_700Bold",
  display: "Newsreader_500Medium",
  displayItalic: "Newsreader_500Medium_Italic",
} as const;

export const fontAssets = {
  Archivo_400Regular,
  Archivo_500Medium,
  Archivo_600SemiBold,
  Archivo_700Bold,
  Newsreader_500Medium,
  Newsreader_500Medium_Italic,
};

/** Tight and exact, like a printed form (web: controls 6, panels 8, dialogs 12). */
export const radius = { sm: 6, md: 6, lg: 8, xl: 12 } as const;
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

import { Alert, Linking } from "react-native";
import { config } from "@/config";

/** Opens a page of the KORAYA web space in the system browser (never inside the app: no session is shared). */
export async function openWeb(path: string): Promise<void> {
  const url = `${config.webUrl}${path.startsWith("/") ? path : `/${path}`}`;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert("Impossible d'ouvrir le navigateur", url);
  }
}

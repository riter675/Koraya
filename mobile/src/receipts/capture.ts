import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import type { LocalFile } from "@/api/queries";

/** Wide enough to read a printed receipt, small enough to stay well under the 10 MB server limit. */
const MAX_WIDTH = 2000;

export type CaptureResult = { file: LocalFile } | { canceled: true } | { denied: "camera" | "library" };

/**
 * Takes a photo (or picks one) and re-encodes it as JPEG at a bounded size. Re-encoding also turns HEIC photos
 * into a format the server accepts (JPEG, PNG or PDF, checked by content).
 */
export async function captureReceipt(source: "camera" | "library"): Promise<CaptureResult> {
  const permission = source === "camera"
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return { denied: source };

  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, allowsEditing: false, exif: false };
  const picked = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = picked.canceled ? undefined : picked.assets[0];
  if (!asset) return { canceled: true };

  const image = await ImageManipulator.manipulate(asset.uri, { maxWidth: MAX_WIDTH }).renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  // The upload takes the file name from the path: give it a readable one (in the cache, cleared by the system).
  const named = new File(Paths.cache, `justificatif-${stamp()}.jpg`);
  if (named.exists) named.delete();
  await new File(saved.uri).move(named);
  return { file: { uri: named.uri, name: named.name, type: "image/jpeg" } };
}

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Receipt-specific messages: the shared UNSUPPORTED_FORMAT text talks about CSV/XLSX imports. */
export const RECEIPT_MESSAGES: Record<string, string> = {
  UNSUPPORTED_FORMAT: "Format non accepté : photo JPEG ou PNG, ou document PDF.",
  FILE_TOO_LARGE: "Fichier trop volumineux (10 Mo maximum).",
  EMPTY_FILE: "Le fichier est vide.",
  FILE_INFECTED: "Le fichier a été refusé par l'analyse antivirus.",
  SCAN_UNAVAILABLE: "L'analyse antivirus est indisponible. Réessayez plus tard.",
  DUPLICATE_RECEIPT: "Ce justificatif est déjà joint à la dépense.",
  TOO_MANY_RECEIPTS: "Cinq justificatifs au maximum par dépense.",
  INVALID_EXPENSE_STATE: "Les justificatifs ne se modifient que sur un brouillon.",
};

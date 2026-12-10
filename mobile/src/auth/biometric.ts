import * as LocalAuthentication from "expo-local-authentication";

/** True when the device can check a fingerprint / face and the person has enrolled one. */
export async function biometricAvailable(): Promise<boolean> {
  try {
    return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
  } catch {
    return false;
  }
}

/** Shows the system prompt; the device code is accepted as a fallback. */
export async function confirmWithBiometrics(promptMessage = "Déverrouiller KORAYA"): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: "Annuler", fallbackLabel: "Utiliser le code" });
  return result.success;
}

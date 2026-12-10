import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { router } from "expo-router";
import { Platform } from "react-native";
import { api, unwrap } from "@/api/client";
import { config } from "@/config";
import { session } from "@/auth/session";

/**
 * Push notifications (ADR-0023). The backend sends generic texts through Expo; the payload only carries
 * `organizationId` and `expenseId`, and the app loads the details itself once the person opens it.
 */

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

let currentToken: string | null = null;

function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

export type PushSetup = "registered" | "denied" | "unavailable";

/** Asks permission (once), then registers this device for the signed-in session. Never throws. */
export async function registerForPush(): Promise<PushSetup> {
  try {
    if (!Device.isDevice || !projectId()) return "unavailable"; // emulators without Play services, or no EAS project yet
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "Activité", importance: AndroidImportance.HIGH });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return "denied";
    const token = (await Notifications.getExpoPushTokenAsync({ projectId: projectId() })).data;
    await unwrap(api.PUT("/api/v1/me/push-devices", { body: { token, platform: Platform.OS === "ios" ? "IOS" : "ANDROID" } }));
    currentToken = token;
    return "registered";
  } catch {
    return "unavailable";
  }
}

/** Called just before the server logout, with the still-valid access token. */
export async function unregisterPush(accessToken: string): Promise<void> {
  if (!currentToken) return;
  await fetch(`${config.apiUrl}/api/v1/me/push-devices/unregister`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ token: currentToken }),
  }).catch(() => undefined);
  currentToken = null;
}

/** Opens the expense a notification is about, in its organization. */
export async function openFromNotification(response: Notifications.NotificationResponse | null | undefined) {
  const data = response?.notification.request.content.data as { organizationId?: string; expenseId?: string } | undefined;
  if (!data?.expenseId || !data.organizationId) return;
  if (session.get().organizationId !== data.organizationId) await session.setOrganization(data.organizationId);
  router.push({ pathname: "/expenses/[id]", params: { id: data.expenseId } });
}

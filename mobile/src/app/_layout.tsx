import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import * as Notifications from "expo-notifications";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { session, useSession } from "@/auth/session";
import { config } from "@/config";
import { isApiError } from "@/lib/errors/api-error";
import { openFromNotification } from "@/notifications/push";
import { colors, fontAssets, fonts } from "@/ui/theme";

SplashScreen.preventAutoHideAsync().catch(() => undefined);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Never retry what the server refused on purpose (permissions, validation, missing).
      retry: (count, e) => count < 2 && (!isApiError(e) || e.status === 0 || e.status >= 500),
    },
  },
});

/** The tabs sit under modals opened first (organization picker, new expense), so closing one never leaves a blank stack. */
export const unstable_settings = { anchor: "(tabs)" };

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const { status, organizationId } = useSession();

  useEffect(() => {
    session.restore();
  }, []);

  useEffect(() => {
    if ((fontsLoaded || fontError) && status !== "loading") SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsLoaded, fontError, status]);

  // Lock again after a while in the background (when biometric unlock is on), and forget cached data on sign-out.
  const backgroundSince = useRef<number | null>(null);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") backgroundSince.current = Date.now();
      if (s === "active" && backgroundSince.current && Date.now() - backgroundSince.current > config.relockAfterMs) session.lock();
      if (s === "active") backgroundSince.current = null;
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (status === "signedOut") queryClient.clear();
  }, [status]);

  // A tapped notification opens its expense once the person is signed in.
  const lastResponse = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (status === "signedIn" && lastResponse) openFromNotification(lastResponse);
  }, [status, lastResponse]);

  if ((!fontsLoaded && !fontError) || status === "loading") return null;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <Stack screenOptions={{
          headerTitleStyle: { fontFamily: fonts.semibold, color: colors.ink },
          headerTintColor: colors.forest,
          headerStyle: { backgroundColor: colors.canvas },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.canvas },
          headerBackButtonDisplayMode: "minimal",
        }}>
          <Stack.Protected guard={status === "signedOut"}>
            <Stack.Screen name="sign-in" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={status === "locked"}>
            <Stack.Screen name="unlock" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={status === "signedIn"}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            {/* A switcher over the tabs once an organization is chosen; the first screen (a card) until then. */}
            <Stack.Screen name="organizations" options={{ title: "Organisation", presentation: organizationId ? "modal" : "card" }} />
            <Stack.Screen name="expenses/new" options={{ title: "Nouvelle dépense", presentation: "modal" }} />
            <Stack.Screen name="expenses/[id]" options={{ title: "Dépense" }} />
            <Stack.Screen name="transactions/[id]" options={{ title: "Transaction" }} />
          </Stack.Protected>
        </Stack>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

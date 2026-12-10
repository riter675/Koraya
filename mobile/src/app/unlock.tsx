import { Fingerprint, LogOut } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Image, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { confirmWithBiometrics } from "@/auth/biometric";
import { session } from "@/auth/session";
import { isApiError } from "@/lib/errors/api-error";
import { unregisterPush } from "@/notifications/push";
import { Button, ErrorNotice, Text } from "@/ui/components";
import { colors, fonts, space } from "@/ui/theme";

/** Shown when a session is stored on the device but protected by biometric unlock. */
export default function Unlock() {
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const finish = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      await session.unlock();
    } catch (e) {
      // A refused refresh already signed the device out; only connectivity problems stay here.
      setError(e);
    } finally {
      setBusy(false);
    }
  }, []);
  const unlock = () => confirmWithBiometrics().then((ok) => (ok ? finish() : undefined));

  // Prompt once on arrival; state only changes after the system sheet answers.
  useEffect(() => {
    confirmWithBiometrics().then((ok) => (ok ? finish() : undefined));
  }, [finish]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.navy, padding: space.xl, justifyContent: "space-between" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Image source={require("../../assets/splash-icon.png")} style={{ width: 34, height: 34 }} />
        <Text style={{ fontFamily: fonts.bold, fontSize: 18, letterSpacing: 4, color: colors.ivory }}>KORAYA</Text>
      </View>
      <View style={{ gap: space.lg }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 36, color: colors.ivory }} accessibilityRole="header">
          Session verrouillée
        </Text>
        <Text style={{ color: colors.mist, fontSize: 15, lineHeight: 22 }}>
          Confirmez votre identité pour accéder aux données de votre organisation.
        </Text>
        {error && !(isApiError(error) && error.status === 401) ? <ErrorNotice error={error} /> : null}
      </View>
      <View style={{ gap: space.md }}>
        <Button kind="onDark" title="Déverrouiller" icon={Fingerprint} onPress={unlock} loading={busy} />
        <Button kind="ghostOnDark" title="Se déconnecter" icon={LogOut} onPress={() => session.signOut(unregisterPush)} />
      </View>
    </SafeAreaView>
  );
}

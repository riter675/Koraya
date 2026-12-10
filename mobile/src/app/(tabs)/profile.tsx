import { router } from "expo-router";
import { Bell, Building2, ChevronRight, Fingerprint, LogOut } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, Linking, Pressable, Switch, View } from "react-native";
import { useCurrentOrg, useMe } from "@/api/queries";
import { biometricAvailable, confirmWithBiometrics } from "@/auth/biometric";
import { session, useSession } from "@/auth/session";
import { registerForPush, unregisterPush, type PushSetup } from "@/notifications/push";
import { Button, Card, Screen, Signature, Text } from "@/ui/components";
import { colors, space } from "@/ui/theme";

export default function Profile() {
  const me = useMe();
  const { org } = useCurrentOrg();
  const { biometricUnlock } = useSession();
  const [bioAvailable, setBioAvailable] = useState(false);
  const [push, setPush] = useState<PushSetup | "pending">("pending");
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    biometricAvailable().then(setBioAvailable);
    registerForPush().then(setPush);
  }, []);

  async function toggleBiometric(on: boolean) {
    // Turning it on requires a successful check now, so a lock the person cannot open is never set.
    if (on && !(await confirmWithBiometrics("Activer le déverrouillage biométrique"))) return;
    await session.setBiometricUnlock(on);
  }

  function signOut() {
    Alert.alert("Se déconnecter", "La session sera fermée sur cet appareil.", [
      { text: "Annuler", style: "cancel" },
      { text: "Se déconnecter", style: "destructive", onPress: async () => { setSigningOut(true); await session.signOut(unregisterPush); } },
    ]);
  }

  const name = [me.data?.firstName, me.data?.lastName].filter(Boolean).join(" ");
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">Profil</Text>
      <View style={{ gap: 2 }}>
        <Text variant="heading">{name || " "}</Text>
        <Text variant="caption">{me.data?.email}</Text>
      </View>
      <Signature />

      <Card style={{ paddingVertical: space.sm }}>
        <Item icon={<Building2 size={20} color={colors.goldInk} />} label="Organisation" detail={org?.tradeName || org?.legalName}
          onPress={() => router.push("/organizations")} />
      </Card>

      <Card style={{ paddingVertical: space.sm }}>
        <Item icon={<Fingerprint size={20} color={colors.goldInk} />} label="Déverrouillage biométrique"
          detail={bioAvailable ? "Empreinte ou Face ID à l'ouverture" : "Non disponible sur cet appareil"}
          right={<Switch value={biometricUnlock} onValueChange={toggleBiometric} disabled={!bioAvailable && !biometricUnlock}
            accessibilityLabel="Déverrouillage biométrique" trackColor={{ true: colors.forest, false: colors.sand }} thumbColor={colors.surface} />} />
        <View style={{ height: 1, backgroundColor: colors.line }} />
        <Item icon={<Bell size={20} color={colors.goldInk} />} label="Notifications"
          detail={push === "registered" ? "Activées sur cet appareil" : push === "denied" ? "Refusées : touchez pour ouvrir les réglages"
            : push === "pending" ? "Vérification…" : "Indisponibles dans cette version de l'application"}
          onPress={push === "denied" ? () => Linking.openSettings() : undefined} />
      </Card>

      <Text variant="caption">
        Mot de passe, double authentification, appareils connectés et export de vos données : espace web KORAYA, rubrique Sécurité.
      </Text>
      <Button title="Se déconnecter" kind="danger" icon={LogOut} onPress={signOut} loading={signingOut} />
    </Screen>
  );
}

function Item({ icon, label, detail, right, onPress }: { icon: ReactNode; label: string; detail?: string | null; right?: ReactNode; onPress?: () => void }) {
  const body = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56 }}>
      {icon}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15 }}>{label}</Text>
        {detail ? <Text variant="caption">{detail}</Text> : null}
      </View>
      {right ?? (onPress ? <ChevronRight size={18} color={colors.mist} /> : null)}
    </View>
  );
  return onPress ? <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>{body}</Pressable> : body;
}

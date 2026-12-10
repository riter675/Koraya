import { useState } from "react";
import { Alert } from "react-native";
import { session } from "@/auth/session";
import { unregisterPush } from "@/notifications/push";

/** Sign-out after a confirmation, shared by every screen that offers it (profile, organization picker). */
export function useSignOut() {
  const [signingOut, setSigningOut] = useState(false);

  function signOut() {
    Alert.alert("Se déconnecter", "La session sera fermée sur cet appareil.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Se déconnecter", style: "destructive",
        onPress: async () => {
          setSigningOut(true);
          try { await session.signOut(unregisterPush); } finally { setSigningOut(false); }
        },
      },
    ]);
  }

  return { signOut, signingOut };
}

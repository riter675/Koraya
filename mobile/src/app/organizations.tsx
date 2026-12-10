import { useQueryClient } from "@tanstack/react-query";
import { Building2, Check, ChevronRight, LogOut } from "lucide-react-native";
import { router } from "expo-router";
import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { useOrganizations } from "@/api/queries";
import { session, useSession } from "@/auth/session";
import { useSignOut } from "@/auth/use-sign-out";
import { Button, Card, Empty, ErrorNotice, Loading, Screen, Text, WebLink } from "@/ui/components";
import { colors } from "@/ui/theme";

const ROLE: Record<string, string> = {
  OWNER: "Propriétaire", ADMINISTRATOR: "Administrateur", FINANCE_MANAGER: "Responsable financier",
  ACCOUNTANT: "Comptable", OPERATOR: "Opérateur", AUDITOR: "Auditeur", VIEWER: "Lecteur",
};

export default function Organizations() {
  const { organizationId } = useSession();
  const orgs = useOrganizations();
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const { signOut, signingOut } = useSignOut();

  async function refresh() {
    setRefreshing(true);
    try { await orgs.refetch(); } finally { setRefreshing(false); }
  }

  async function choose(id: string) {
    if (id !== organizationId) {
      // Data of the previous organization never shows under the new one.
      qc.removeQueries({ predicate: (q) => q.queryKey[0] === "org" });
      await session.setOrganization(id);
    }
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  return (
    <Screen edges={["left", "right", "bottom"]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.forest} />}>
      <Text variant="caption" style={{ fontSize: 15 }}>Choisissez l’organisation dans laquelle travailler.</Text>
      {orgs.isPending ? <Loading /> : orgs.error ? <ErrorNotice error={orgs.error} onRetry={() => orgs.refetch()} /> :
        orgs.data.length === 0 ? (
          <Empty icon={Building2} title="Aucune organisation"
            text="Créez votre organisation dans l’espace web, ou ouvrez le lien d’invitation reçu par e-mail, puis tirez pour actualiser."
            action={<WebLink path="/app/organizations/new" title="Créer mon organisation" kind="primary" />} />
        ) : orgs.data.map((o) => (
          <Card key={o.id} onPress={() => choose(o.id!)} accessibilityLabel={`${o.tradeName || o.legalName}${o.id === organizationId ? ", sélectionnée" : ""}`}
            style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="heading">{o.tradeName || o.legalName}</Text>
              <Text variant="caption">{ROLE[o.myRole ?? ""] ?? o.myRole}</Text>
            </View>
            {o.id === organizationId ? <Check size={20} color={colors.forest} /> : <ChevronRight size={20} color={colors.muted} />}
          </Card>
        ))}
      {/* Without an organization the tabs (and their profile screen) are out of reach: signing out must stay possible here. */}
      {!organizationId ? <Button title="Se déconnecter" kind="ghost" icon={LogOut} onPress={signOut} loading={signingOut} /> : null}
    </Screen>
  );
}

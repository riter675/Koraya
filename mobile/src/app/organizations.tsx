import { useQueryClient } from "@tanstack/react-query";
import { Building2, Check, ChevronRight } from "lucide-react-native";
import { router } from "expo-router";
import { View } from "react-native";
import { useOrganizations } from "@/api/queries";
import { session, useSession } from "@/auth/session";
import { Card, Empty, ErrorNotice, Loading, Screen, Text } from "@/ui/components";
import { colors } from "@/ui/theme";

const ROLE: Record<string, string> = {
  OWNER: "Propriétaire", ADMINISTRATOR: "Administrateur", FINANCE_MANAGER: "Responsable financier",
  ACCOUNTANT: "Comptable", OPERATOR: "Opérateur", AUDITOR: "Auditeur", VIEWER: "Lecteur",
};

export default function Organizations() {
  const { organizationId } = useSession();
  const orgs = useOrganizations();
  const qc = useQueryClient();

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
    <Screen edges={["left", "right", "bottom"]}>
      <Text variant="caption" style={{ fontSize: 15 }}>Choisissez l’organisation dans laquelle travailler.</Text>
      {orgs.isPending ? <Loading /> : orgs.error ? <ErrorNotice error={orgs.error} onRetry={() => orgs.refetch()} /> :
        orgs.data.length === 0 ? (
          <Empty icon={Building2} title="Aucune organisation" text="Créez votre organisation ou acceptez une invitation depuis l'espace web KORAYA." />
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
    </Screen>
  );
}

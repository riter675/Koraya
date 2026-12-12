import { ArrowLeftRight, House, Receipt, UserRound } from "lucide-react-native";
import { Redirect, Tabs } from "expo-router";
import { useSession } from "@/auth/session";
import { colors, fonts } from "@/ui/theme";

export default function TabsLayout() {
  const { organizationId } = useSession();
  // Everything below works inside one organization: pick it first.
  if (!organizationId) return <Redirect href="/organizations" />;

  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.forest,
      tabBarInactiveTintColor: colors.muted,
      tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 12 },
      // Paper ground and an ink edge, like the web navigation.
      tabBarStyle: { backgroundColor: colors.paper, borderTopColor: colors.rule },
      sceneStyle: { backgroundColor: colors.canvas },
    }}>
      <Tabs.Screen name="index" options={{ title: "Accueil", tabBarIcon: ({ color }) => <House size={22} color={color} /> }} />
      <Tabs.Screen name="transactions" options={{ title: "Transactions", tabBarIcon: ({ color }) => <ArrowLeftRight size={22} color={color} /> }} />
      <Tabs.Screen name="expenses" options={{ title: "Dépenses", tabBarIcon: ({ color }) => <Receipt size={22} color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: "Profil", tabBarIcon: ({ color }) => <UserRound size={22} color={color} /> }} />
    </Tabs>
  );
}

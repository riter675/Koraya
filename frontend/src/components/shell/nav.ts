import { ArrowLeftRight, CalendarCheck, BarChart3, BookOpenCheck, Building2, FileUp, Gauge, KeyRound, Landmark, PiggyBank, Receipt, ScrollText, Settings, Truck, Users, Webhook } from "lucide-react";
import type { Permission } from "@/lib/permissions";

export interface NavItem { href: string; label: string; Icon: typeof Gauge; needs?: Permission[] }
export interface NavGroup { label: string; items: NavItem[] }

/** Navigation of an organization. An item appears only when the backend granted one of its permissions. */
export const NAV: NavGroup[] = [
  { label: "Pilotage", items: [
    { href: "", label: "Vue d'ensemble", Icon: Gauge },
    { href: "/month-review", label: "Revue du mois", Icon: CalendarCheck, needs: ["RECONCILIATION_READ"] },
    { href: "/reports", label: "Rapports", Icon: BarChart3, needs: ["REPORT_READ"] },
  ] },
  { label: "Données financières", items: [
    { href: "/sources", label: "Sources et comptes", Icon: Landmark, needs: ["SOURCE_READ"] },
    { href: "/imports", label: "Imports", Icon: FileUp, needs: ["IMPORT_READ"] },
    { href: "/transactions", label: "Transactions importées", Icon: ArrowLeftRight, needs: ["TRANSACTION_READ"] },
    { href: "/reconciliation", label: "Rapprochement", Icon: BookOpenCheck, needs: ["RECONCILIATION_READ"] },
  ] },
  { label: "Dépenses", items: [
    { href: "/expenses", label: "Dépenses", Icon: Receipt, needs: ["EXPENSE_READ"] },
    { href: "/suppliers", label: "Fournisseurs", Icon: Truck, needs: ["SUPPLIER_READ"] },
    { href: "/budgets", label: "Budgets", Icon: PiggyBank, needs: ["BUDGET_READ"] },
  ] },
  { label: "Gouvernance", items: [
    { href: "/audit", label: "Journal d'audit", Icon: ScrollText, needs: ["AUDIT_READ"] },
    { href: "/members", label: "Membres", Icon: Users, needs: ["MEMBER_READ"] },
    { href: "/settings", label: "Organisation", Icon: Building2, needs: ["ORG_READ"] },
  ] },
  { label: "Développeurs", items: [
    { href: "/developers/api-keys", label: "Clés d'API", Icon: KeyRound, needs: ["API_KEY_MANAGE"] },
    { href: "/developers/webhooks", label: "Webhooks", Icon: Webhook, needs: ["WEBHOOK_MANAGE"] },
  ] },
];

export const ACCOUNT_NAV: NavItem = { href: "/app/account", label: "Mon compte", Icon: Settings };

/** The nav item that owns a path inside an organization (longest matching prefix), for route-level permission checks. */
export function routeRequirement(orgPath: string): NavItem | undefined {
  const items = NAV.flatMap((g) => g.items).filter((i) => i.href !== "" && (orgPath === i.href || orgPath.startsWith(`${i.href}/`)));
  return items.sort((a, b) => b.href.length - a.href.length)[0];
}

import type { Metadata } from "next";
import { SettingsPage } from "@/features/organizations/SettingsPage";

export const metadata: Metadata = { title: "Organisation" };
export default function Page() { return <SettingsPage />; }
